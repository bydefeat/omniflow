# OmniFlow: technical feasibility of official PDFs (NĐ 30/2020) and digital signatures (PAdES)

Date: 2026-12-18. The OmniFlow repo was only read, never modified. All experiments ran in
`C:\Users\Vani\AppData\Local\Temp\claude\s\697764269140\scratchpad\poc-sign\`.

## TL;DR

- **Both work, and the PoC proves it.** It ran on Node 24.22, with pure-JS libraries and no Chrome. It generates an A4 tờ trình in Vietnamese following the NĐ30 layout, then **two people sign in sequence** using incremental updates and a visible appearance. Both signatures check out as valid in 3 places:
  1. the in-app verifier (pkijs), including the chain back to the internal CA
  2. **pyHanko 0.38.2**, an independent validator with difference analysis similar to Adobe's: *"Sig_1 … All modifications relate to signing and form filling operations … judged VALID"*, *"Sig_2 … covers the entire file … VALID"*
  3. negative tests, which all fail correctly: changing 1 byte gives "Message digest doesn't match"; the wrong CA gives "No valid certificate paths found"; appending page content after signing makes pyHanko report *INVALID (illegitimate modifications)*.
- **Recommended stack:** `@cantoo/pdf-lib` (generation **and** incremental placeholder) + `@cantoo/fontkit` + `@signpdf/signpdf` (fills ByteRange/Contents) + `pkijs`/`asn1js` (CMS CAdES-detached and verification) + `node-forge` (issues certificates from the internal CA). Font: **Tinos** (metric-compatible with Times New Roman).
- **Mandatory pitfall:** do NOT use `@signpdf/placeholder-pdf-lib`. It runs on the original `pdf-lib@1.17.1`, which has no incremental save, so saving rewrites the whole file and **breaks earlier signatures**. It also hardcodes the field name `T: 'Signature1'`. A custom placeholder of about 80 lines is needed, using `PDFDocument.load(bytes, { forIncrementalUpdate: true })` from `@cantoo/pdf-lib`. That is the version in the PoC.

## 1. Current state of the code (read-only)

- Printing: `src/shared/components/ui/print-button.tsx` only calls `window.print()`, and `globals.css` uses `@media print` to hide the sidebar and header. It prints the web UI (the antd Card); there is no official document template, no số ký hiệu, and no signature block.
- Attachments: uploaded in `requests.action.ts`, with magic-byte checks in `requests.service.ts`. They are stored through `src/shared/libs/storage.lib.ts`, which has **2 drivers**: local disk at `uploads/` and S3 when `DEFEAT_S3_BUCKET_NAME` is set. Keys are uuidv7 and are checked against a regex. They are served at `src/app/api/files/[fileId]/route.ts`, which checks `canViewRequest`; PDFs are served inline without a CSP sandbox. → Signed PDFs can reuse `saveFile`/`readStoredFile` as they are.
- No PDF, crypto or signing library exists in `package.json` yet. `next.config.ts` has no `serverExternalPackages`.
- `approvals` has `actedById`/`onBehalfOfId`, so delegated (ủy quyền) signing can be shown in the signature block. Under NĐ30 that means a **"KT."** or **"TUQ."** prefix before the title, with the signature made by the delegate's own certificate.

## 2. PDF generation: options compared

| Option | Vietnamese text | Layout (wrap/justify/tables/page breaks) | Signature box coordinates | Deployment cost | Verdict |
|---|---|---|---|---|---|
| **@cantoo/pdf-lib 2.11.1** (active fork of pdf-lib, updated 09/2026) | OK with fontkit and an embedded TTF (tested) | Manual: wrap and justify took about 30 lines in the PoC; tables and page breaks must be written by hand | **Known exactly**, because the code places them | 0, pure JS | **Chosen.** One library for both generation and signing |
| @react-pdf/renderer 4.9.2 | OK (tested, `Font.register` with Tinos) | Very good: flexbox, `textAlign: justify`, automatic tables and page breaks. Rendering a 30-row table took 535 ms | **Unknown**: auto-paging decides where the signature block lands (in the test the slot was hardcoded and landed on the table, see `out/rp-p2.png`). A workaround is needed, such as finding an anchor text with pdfjs or putting the signature block on a fixed last page | 0. Next already lists it in the default `serverExternalPackages` | Strong alternative if templates multiply |
| Puppeteer/Playwright HTML→PDF | Best (HTML/CSS `@page`) | Best | Must be computed from the DOM | Chromium on Ubuntu 22.04 adds ~300 MB on disk, ~150–300 MB RAM per render, plus system libraries (`playwright install --with-deps chromium`). Playwright is already a devDependency for e2e | Too heavy for a demo; skip |
| pdfkit 0.18 | OK | Better than pdf-lib (built-in wrap) | Known | 0 | Cannot load an existing PDF for incremental signing, so pdf-lib is still needed. Two libraries add no benefit |
| Typst | Very good | Very good | Known | Needs an extra binary on the server, or the WASM build | Overkill |

**Font:** Times New Roman is licensed by Monotype. It cannot be redistributed or embedded freely, and Ubuntu does not ship it. **Tinos** is metric-compatible with TNR, so line breaks match exactly. Note: in `google/fonts`, Tinos has **moved to `ofl/tinos` (SIL OFL 1.1)**, so it is no longer Apache. Embedding it in PDFs is fine. Download from `https://raw.githubusercontent.com/google/fonts/main/ofl/tinos/Tinos-{Regular,Bold,Italic,BoldItalic}.ttf` and commit it to `assets/fonts/` together with the OFL file. Noto Serif is the fallback if needed, but it is not TNR-compatible.

**NĐ30 parameters used** (Phụ lục I; confirm against the official text when finishing the templates): A4; margins top 20–25 mm, bottom 20–25 mm, left 30–35 mm, right 15–20 mm; Quốc hiệu 12–13pt bold caps; Tiêu ngữ 13–14pt bold, underlined across its full width; issuing body name in bold caps, underlined for 1/3–1/2 of its width; "Số: 12/TTr-CNTT" 13pt; place and date 13–14pt italic; document type and trích yếu 13–14pt bold, centered; body 13–14pt, justified, first-line indent 1–1.27 cm; "Nơi nhận:" 12pt bold italic, entries 11pt; title and full name of the signer in bold. The visible appearance of an electronic signature also has its own rules in Phụ lục I (signature image or seal image, plus signing time in ISO 8601 with Vietnam time zone…). **I have not verified the exact wording of those rules**; check them when designing the appearance.

## 3. PAdES signing in Node: findings

Current versions as of 12/2026 (`npm view`): `@signpdf/*` **4.1.0** (11/2026), `pdf-lib` 1.17.1 (**frozen since 2022**), `@cantoo/pdf-lib` **2.11.1**, `@cantoo/fontkit` 2.0.12, `node-forge` 1.4.5, `pkijs` **4.0.1** (ESM-only, `"type": "module"`), `asn1js` 4.1.0.

- `@signpdf/signpdf` 4.1.0 (`SignPdf.sign`) finds the **single** ByteRange placeholder (`/ByteRange [0 /********** /********** /**********]`). It ignores ByteRanges that are already filled in, so it works on a PDF that already has signatures. It computes `ByteRange[3] = pdf.length - ByteRange[2]`, so the signature always covers the whole file at signing time. It calls `signer.sign(bytesWithoutContents)` and pads the hex with zeros. It throws if there is **more than one** placeholder.
- `@signpdf/signer-p12` 4.1.0 produces **adbe.pkcs7.detached** through forge, with a `signingTime` attribute and **no** `signing-certificate-v2`. That makes it non-PAdES (it is PKCS#7 the Adobe way). `node-forge`'s `pkcs7._attributeToAsn1` only supports contentType, messageDigest and signingTime (*"TODO: generalize"*), so it **cannot** add ESS signing-certificate-v2. → I wrote a custom **CadesSigner using pkijs** (`SubFilter /ETSI.CAdES.detached`, signedAttrs = contentType + messageDigest + **signingCertificateV2** (SHA-256 of the cert), no signingTime, as PAdES B-B requires; the time is in `/M`). pyHanko accepts it.
- `@signpdf/placeholder-pdf-lib` 4.1.0: peer `pdf-lib ^1.17.1`, **not incremental**, field name always `Signature1`, empty appearance (BBox only). **Do not use it for multiple signatures.**
- `@signpdf/placeholder-plain` 4.1.0: incremental, but it parses the PDF "by hand" and has known limitations with xref streams and object streams. Not tested; not recommended.
- `@cantoo/pdf-lib`: `PDFDocument.load(bytes, { forIncrementalUpdate: true })` followed by `save()` → **appends only the changed objects** (page/Annots, AcroForm, new objects) after the old `%%EOF`. Its README includes an example of an incremental signature placeholder (integration test #20). The PoC confirms that the earlier signature stays valid.
- **Visible appearance:** a Form XObject (`/AP /N`) attached to the widget. It embeds the Tinos font again in each increment, then uses `font.encodeText(text)` for the Tj operator. Each increment grows by ~55 KB (an embedded font subset plus a 16 KB placeholder). **Do not draw onto page content (`page.drawText`) after a signature exists.** pyHanko and Adobe count that as an illegitimate change (negative test 3).
- **Placeholder size:** the actual CMS was 2,474–2,498 bytes (RSA-2048 + 2 certs). 8 KB is enough without a TSA; 16 KB was used to leave room for a timestamp token (+3–6 KB).
- **TSA (optional, not tested):** add an unsigned attribute `id-aa-timeStampToken` (1.2.840.113549.1.9.16.2.14) = TSA response for SHA-256(signatureValue) (RFC 3161, for example freetsa.org for the demo). pkijs has `TimeStampReq`/`TimeStampResp`. This gives PAdES B-T; without it the level is B-B.
- **Locking the document (optional):** the first signature can be a *certification* signature with DocMDP P=2 (only form filling and signing allowed). Adobe then enforces it. The PoC skips this, but it matters less because the app already controls the file.
- **Keys:** forge generates RSA in pure JS, so it is slow (the 5 s of the PoC is mostly 3 key generations). In production use `crypto.generateKeyPairSync('rsa', { modulusLength: 2048 })` from `node:crypto` and keep forge only for building and signing the X.509. Private keys can be stored as **encrypted PKCS#8** (`key.export({ type: 'pkcs8', format: 'der', cipher: 'aes-256-cbc', passphrase })`) without PKCS#12. The PoC used PKCS#12 with AES-256 (`forge.pkcs12.toPkcs12Asn1(..., { algorithm: 'aes256', count: 100000 })`), which works the same way.

## 4. In-app verification

`verify.mjs` (~50 lines) does the following:
1. Finds every `/ByteRange [a b c d]` in the file (latin1 regex).
2. signedBytes = `pdf[a..a+b] ‖ pdf[c..c+d]`; CMS = hex `pdf[b+1 .. c-1]` (trailing zero padding is fine because asn1js ignores it).
3. `new pkijs.SignedData(...).verify({ signer: 0, data: signedBytes, trustedCerts: [rootCa], checkChain: true })`. This checks messageDigest, the RSA signature over signedAttrs, and the chain to the internal root.
4. Records the signer CN, `coversWholeFile = (c + d === pdf.length)`, and the SHA-256 of each revision.

**Rule for the app** (negative test 3 shows why): the document is only valid when every signature verifies **and the last signature covers the whole file**. Otherwise show "Tài liệu đã bị sửa đổi sau lần ký cuối" (the document was modified after the last signature). The in-app verifier does **not** perform DocMDP difference analysis between revisions as pyHanko and Adobe do, so it cannot detect when signer 2 changes content between sig 1 and sig 2. Two ways to reduce that risk: (a) store the SHA-256 of each version in the DB and compare when someone uploads a file to check it; (b) for an external audit, use Adobe or pyHanko (`pyhanko sign validate --trust ca.pem file.pdf`).

Verification page: `/verify/[code]` shows the "Mã tra cứu" printed on the document (OF-2026-000123). It lists the signers, signing times, certificate serials, the file SHA-256, and Valid/Invalid status, and lets someone upload a PDF to compare its hash with the stored version. A QR code, if wanted, needs the `qrcode` package; it can be skipped by printing the code as text.

## 5. PoC: how to run and results

```
cd C:\Users\Vani\AppData\Local\Temp\claude\s\697764269140\scratchpad\poc-sign
node run.mjs         # CA + 2 users (PKCS#12 AES-256 + PIN) → tờ trình → sign (Trưởng phòng) → sign (Giám đốc) → verify
node negative.mjs    # tamper 1 byte / wrong CA / append page content after signing
node react-pdf.mjs   # 3-page phiếu đề nghị (30 table rows) with react-pdf → sign twice → verify
```
Files: `ca.mjs` (internal CA, issuing certs, p12), `document.mjs` (NĐ30 layout with @cantoo/pdf-lib), `sign.mjs` (incremental placeholder, visible appearance, CadesSigner), `verify.mjs`. Output is in `out/`: `0-unsigned.pdf`, `1-signed.pdf`, `2-signed.pdf` (open it in Adobe or Foxit and import `out/ca.pem` as a trusted root to see green), `3-modified-after-sign.pdf`, `rp-signed.pdf`, `2-signed.png`. pyHanko is in the venv at `...\scratchpad\venv-hanko`, run through `...\scratchpad\hanko_check.py <ca.pem> <pdf>`.

Results:
| Case | In-app verifier | pyHanko 0.38.2 |
|---|---|---|
| `2-signed.pdf`, Sig_1 (Phạm Đức Anh) | valid, chain OK, coversWholeFile=false | VALID, "modifications relate to signing and form filling … compatible" |
| `2-signed.pdf`, Sig_2 (Trần Minh Quân) | valid, chain OK, coversWholeFile=true | VALID, covers entire file |
| 1 byte changed | both invalid: "Message digest doesn't match" | — |
| Wrong trust anchor | both invalid: "No valid certificate paths found" | — |
| Page content appended after signing | crypto valid, **coversWholeFile=false for both** → the app must flag it | **INVALID** for both |
| react-pdf, 3 pages + 2 signatures | both valid | both VALID |

**Not tested:** opening the files in Adobe Reader or Foxit on a real machine (no GUI was available). pyHanko's validation logic is close to Adobe's, but someone should still open `out/2-signed.pdf` manually before the demo. Also not tested: TSA, DocMDP, and bundling with Turbopack inside Next. pkijs is ESM-only and fontkit is heavy, so add them to `serverExternalPackages` if bundling fails, and use the Node runtime instead of Edge.

### Exact package versions that worked
```
@cantoo/pdf-lib 2.11.1   @cantoo/fontkit 2.0.12
@signpdf/signpdf 4.1.0   @signpdf/utils 4.1.0
pkijs 4.0.1              asn1js 4.1.0
node-forge 1.4.5         (@react-pdf/renderer 4.9.2, only if that path is chosen)
```
(`pdf-lib`, `@pdf-lib/fontkit`, `@signpdf/placeholder-*` and `@signpdf/signer-p12` are installed in the PoC for comparison but **are not needed**.)

### Key snippets that worked

Incremental placeholder with visible appearance (`sign.mjs`):
```js
const doc = await PDFDocument.load(pdfBytes, { forIncrementalUpdate: true });
const f = await loadFonts(doc);                     // registerFontkit + embedFont(Tinos, { subset: true })
let ops = `q 0.8 0 0 RG 1 w 1 1 ${w - 2} ${h - 2} re S Q\nBT 0.8 0 0 rg\n`;
for (const [fk, size, text] of lines) { ops += `/${fk} ${size} Tf 6 ${ty} Td ${fontOf[fk].encodeText(text)} Tj -6 ${-ty} Td\n`; ty -= size + 4; }
const ap = doc.context.stream(ops + "ET", { Type: "XObject", Subtype: "Form", BBox: [0, 0, w, h],
  Resources: { Font: { F1: f.regular.ref, F2: f.bold.ref } } });
const byteRange = PDFArray.withContext(doc.context); byteRange.push(PDFNumber.of(0));
for (let i = 0; i < 3; i++) byteRange.push(PDFName.of("**********"));
const sigDict = doc.context.obj({ Type: "Sig", Filter: "Adobe.PPKLite", SubFilter: "ETSI.CAdES.detached",
  ByteRange: byteRange, Contents: PDFHexString.of("0".repeat(16384 * 2)),
  Reason: PDFHexString.fromText(reason), Name: PDFHexString.fromText(signerName), M: PDFString.fromDate(signingTime) });
const buf = new Uint8Array(sigDict.sizeInBytes()); sigDict.copyBytesInto(buf, 0);
const sigRef = doc.context.register(PDFInvalidObject.of(buf));          // keeps it out of object streams
const widget = doc.context.register(doc.context.obj({ Type: "Annot", Subtype: "Widget", FT: "Sig", Rect: slot.rect,
  V: sigRef, T: PDFString.of(fieldName /* unique: Sig_1, Sig_2 … */), F: 4, P: page.ref, AP: { N: doc.context.register(ap) } }));
// push widget into page /Annots and AcroForm /Fields, SigFlags = 3
return Buffer.from(await doc.save({ useObjectStreams: false }));       // appends an increment
// then: new SignPdf().sign(withPlaceholder, new CadesSigner(identity))
```

CAdES signer (pkijs). The full version is `CadesSigner` in `sign.mjs`:
```js
const signingCertificateV2 = new asn1js.Sequence({ value: [new asn1js.Sequence({ value: [
  new asn1js.Sequence({ value: [new asn1js.OctetString({ valueHex: sha256(certDer) })] })] })] });
signedAttrs: [contentType(1.2.840.113549.1.9.3 = data), messageDigest(1.2.840.113549.1.9.4 = sha256(content)),
              Attribute("1.2.840.113549.1.9.16.2.47", [signingCertificateV2])]
await signedData.sign(webcryptoKey, 0, "SHA-256");    // RSASSA-PKCS1-v1_5
```

## 6. Proposed module layout for OmniFlow (following the existing `src/modules/<x>/<x>.{schema,service,action,query}.ts` convention)

```
assets/fonts/Tinos-*.ttf, OFL.txt
src/shared/libs/pdf.lib.ts              loadFonts(doc), wrap/justify, drawTable with page breaks, mm(), A4/NĐ30 margins
src/modules/documents/
  documents.schema.ts                   documents, document_versions, document_counters
  documents.templates.ts                renderCongVan / renderToTrinh / renderPhieuDeNghi(request, items, signers) → { bytes, slots }
  documents.service.ts                  issueNumber (số/ký hiệu per year + type + department), buildDocument(requestId)
  documents.action.ts / .query.ts
src/modules/signatures/
  signatures.schema.ts                  signing_certificates, document_signatures
  signatures.ca.ts                      internal root CA (loads CA key from file/env), issueCertificate(user)
  signatures.provider.ts                type SigningProvider = { certificateChain(userId), signDigest(userId, digest, ctx) }
                                        → internalCaProvider (decrypts key with PIN); later vnptSmartCaProvider / viettelMySignProvider
  signatures.service.ts                 addPlaceholder (incremental) + CMS builder + verifyPdf
  signatures.action.ts                  signApproval(approvalId, pin) is called inside approve
src/app/api/documents/[documentId]/pdf/route.ts   serves the PDF inline (same pattern as /api/files/[fileId], checks canViewRequest)
src/app/verify/[code]/page.tsx                    public or post-login verification page
```
**Provider abstraction, the important part:** keep building the CMS/signedAttrs **inside the app** and send only the **hash of signedAttrs** to the provider to get back the raw signature. This "hash signing" approach is the remote signing model VNPT SmartCA and Viettel MySign use. They also require the user to confirm in a mobile app, so the call is **asynchronous** (push → poll/callback, which can take tens of seconds). This affects the flow: the approval step needs a "Chờ ký số" (awaiting signature) state instead of signing synchronously as the internal CA does. The PoC uses the same CMS builder for both cases; it only swaps the `signer.key.sign` part. (I have not checked the VNPT/Viettel API details; they require a partner contract and sandbox credentials.)

Proposed approval flow: the request is submitted → OmniFlow renders the PDF v1 (no signature, with a document number and lookup code) → at each step marked `requiresSignature` the approver presses "Duyệt & ký" (approve and sign) and enters their PIN → incremental signature → v2, v3… → when the last step finishes, status is ISSUED and the file can be printed or downloaded. Rejecting or recalling keeps the versions for audit.

## 7. Required DB tables (Drizzle, same style as the repo)

- `signing_certificates`: id, userId → user, provider enum(`INTERNAL_CA`,`VNPT_SMARTCA`,`VIETTEL_MYSIGN`), serialNumber unique, subjectDn, certPem text, **encryptedPrivateKey** bytea/text (PKCS#8 encrypted with aes-256-cbc using the user's PIN, scrypt/PBKDF2; null for remote providers), externalCredentialId (remote), notBefore, notAfter, status enum(`ACTIVE`,`REVOKED`,`EXPIRED`), revokedAt, revokedReason, createdAt. Partial unique index: one ACTIVE per (userId, provider).
- `documents`: id, requestId → requests (unique), docType enum(`CONG_VAN`,`TO_TRINH`,`PHIEU_DE_NGHI`), number varchar (for example `12/TTr-CNTT`), verifyCode unique, status enum(`DRAFT`,`SIGNING`,`ISSUED`,`REVOKED`), currentVersion int, issuedAt, createdAt.
- `document_versions`: id, documentId, version int, storageKey (through `saveFile`), sha256 char(64), sizeBytes, createdById, createdAt; unique(documentId, version). Append-only.
- `document_signatures`: id, documentId, versionId (the version this signature produced), approvalId → approvals, signerId → user, onBehalfOfId (ủy quyền), certificateId → signing_certificates, fieldName, reason, signedAt, byteRange int[4], signedSha256, cmsSha256, createdAt.
- `document_counters`: (year, docType, departmentId) PK, lastNumber, so number assignment is atomic like `request_counters`.
- `request_types` / `approval_steps`: add `documentType` and `requiresSignature boolean`.
- Root CA key: **not in the DB**. Keep it in a file outside the repo with 600 permissions, or in an env path such as `DEFEAT_SIGNING_CA_KEY_PATH` plus a passphrase env. Only the CA cert PEM goes into the repo or the DB for verification.

## 8. Risks and notes

1. **Legal status:** certificates from the internal CA are **not** a "chữ ký số" under Luật Giao dịch điện tử 2023 / NĐ 130/2018 (that needs a licensed CA under the national root). Present it in the demo as "ký số nội bộ, sẵn sàng thay bằng VNPT SmartCA/Viettel MySign". Adobe or Foxit will show "validity unknown" until the root CA is imported manually.
2. **PIN and private keys:** decryption happens on the server, so the server holds the plaintext key while signing. That is acceptable for a demo but not "sole control" of the user. Requirements: rate-limit wrong PINs (reuse the `signInFailures` pattern), audit every signature, and never log the PIN or key.
3. **Breaking signatures by mistake:** every change to a PDF after signing MUST go through `forIncrementalUpdate` and only add annotations or fields. A single `PDFDocument.load` + `save()` without that flag, or a "print to PDF", breaks every earlier signature. Treat stored versions as immutable.
4. **Concurrent signing:** two approvers signing the same version at once would create two branches. Lock per document (`SELECT … FOR UPDATE` on `documents`, or check `currentVersion`) inside the approval transaction.
5. **File size:** about +55 KB per signature, because each increment embeds the font subset again. Five signatures come to about 300 KB, which is acceptable. It could be optimized by reusing the font object in the appearance, but that is not worth it.
6. **Signature box coordinates** depend on the template. With pdf-lib they are known; switching to react-pdf or HTML needs an anchor mechanism.
7. **Bundling/runtime:** pkijs is ESM-only, and fontkit and forge are large. Run in route handlers or server actions on the Node runtime, and add them to `serverExternalPackages` if Turbopack has trouble. Not tested inside Next 16.4.
8. **Verifier limits:** the in-app verifier does no DocMDP difference analysis and no revocation (CRL/OCSP) checks. For the internal CA, revocation is simply a lookup of the `signing_certificates.status` column.
9. **Fonts:** commit the Tinos TTF and OFL into the repo; do not rely on system fonts on Ubuntu.
10. **Printing:** "In văn bản" (print document) should open the rendered PDF inline (`/api/documents/[id]/pdf`) and let the browser's PDF viewer print it, which keeps the A4 layout exact. Keep `window.print()` only for printing the web view of a request.

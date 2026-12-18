import { spawn } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";

import { PDFDocument } from "@cantoo/pdf-lib";

const OFFICE_EXTENSIONS = new Set(["doc", "docx", "odt", "rtf"]);
const IMAGE_EXTENSIONS = new Set(["png", "jpg", "jpeg"]);
const A4: [number, number] = [595.28, 841.89];
const IMAGE_MARGIN = 36;
const CONVERT_TIMEOUT_MS = 60_000;

export class ConversionError extends Error {}

export const CONVERTIBLE_EXTENSIONS = ["pdf", ...OFFICE_EXTENSIONS, ...IMAGE_EXTENSIONS];

function extensionOf(fileName: string) {
  return path.extname(fileName).slice(1).toLowerCase();
}

function isPdf(bytes: Uint8Array) {
  return Buffer.from(bytes.subarray(0, 5)).toString("latin1") === "%PDF-";
}

async function imageToPdf(bytes: Uint8Array, extension: string) {
  const doc = await PDFDocument.create();
  const image = extension === "png" ? await doc.embedPng(bytes) : await doc.embedJpg(bytes);
  const landscape = image.width > image.height;
  const [width, height] = landscape ? [A4[1], A4[0]] : A4;
  const scale = Math.min((width - 2 * IMAGE_MARGIN) / image.width, (height - 2 * IMAGE_MARGIN) / image.height, 1);
  const page = doc.addPage([width, height]);
  page.drawImage(image, {
    x: (width - image.width * scale) / 2,
    y: (height - image.height * scale) / 2,
    width: image.width * scale,
    height: image.height * scale,
  });
  return doc.save({ useObjectStreams: false });
}

function runSoffice(binary: string, args: string[]) {
  return new Promise<void>((resolve, reject) => {
    const child = spawn(binary, args, { stdio: "ignore", windowsHide: true, env: { ...process.env, http_proxy: "http://0.0.0.0:0", https_proxy: "http://0.0.0.0:0" } });
    const timer = setTimeout(() => {
      child.kill("SIGKILL");
      reject(new ConversionError("Chuyển đổi tài liệu quá thời gian cho phép"));
    }, CONVERT_TIMEOUT_MS);
    child.on("error", (error: NodeJS.ErrnoException) => {
      clearTimeout(timer);
      reject(
        new ConversionError(
          error.code === "ENOENT"
            ? "Máy chủ chưa cài LibreOffice nên chưa chuyển được tệp Word sang PDF. Hãy tải lên bản PDF hoặc cấu hình DEFEAT_SOFFICE_PATH"
            : "Không chạy được LibreOffice để chuyển đổi tài liệu",
        ),
      );
    });
    child.on("exit", (code) => {
      clearTimeout(timer);
      if (code === 0) resolve();
      else reject(new ConversionError("LibreOffice không chuyển được tài liệu sang PDF"));
    });
  });
}

async function officeToPdf(bytes: Uint8Array, extension: string) {
  const dir = await mkdtemp(path.join(tmpdir(), "omniflow-convert-"));
  try {
    const input = path.join(dir, `input.${extension}`);
    await writeFile(input, bytes);
    await runSoffice(process.env.DEFEAT_SOFFICE_PATH || "soffice", [
      `-env:UserInstallation=${pathToFileURL(path.join(dir, "profile")).href}`,
      "--headless",
      "--norestore",
      "--nolockcheck",
      "--nodefault",
      "--convert-to",
      "pdf",
      "--outdir",
      dir,
      input,
    ]);
    const output = await readFile(path.join(dir, "input.pdf")).catch(() => {
      throw new ConversionError("LibreOffice không tạo ra tệp PDF");
    });
    return new Uint8Array(output);
  } finally {
    await rm(dir, { recursive: true, force: true }).catch(() => undefined);
  }
}

export async function convertToPdf(bytes: Uint8Array, fileName: string): Promise<Uint8Array> {
  const extension = extensionOf(fileName);
  if (extension === "pdf") {
    if (!isPdf(bytes)) throw new ConversionError("Tệp không phải PDF hợp lệ");
    return bytes;
  }
  if (IMAGE_EXTENSIONS.has(extension)) {
    return imageToPdf(bytes, extension === "png" ? "png" : "jpg").catch((error) => {
      if (error instanceof ConversionError) throw error;
      throw new ConversionError("Ảnh không hợp lệ hoặc không đọc được");
    });
  }
  if (OFFICE_EXTENSIONS.has(extension)) return officeToPdf(bytes, extension);
  throw new ConversionError(`Chưa hỗ trợ định dạng .${extension}. Chấp nhận: ${CONVERTIBLE_EXTENSIONS.join(", ")}`);
}

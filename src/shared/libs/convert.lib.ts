const PDF_MAGIC = [0x25, 0x50, 0x44, 0x46, 0x2d];

export async function convertToPdf(bytes: Uint8Array, fileName: string): Promise<Uint8Array> {
  if (PDF_MAGIC.every((byte, i) => bytes[i] === byte)) return bytes;
  throw new Error(`Chưa hỗ trợ chuyển tệp "${fileName}" sang PDF, vui lòng tải lên bản PDF`);
}

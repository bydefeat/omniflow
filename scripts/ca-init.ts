import { ensureOrganizationCertificate } from "@/modules/signatures/signatures.seed";
import { ensureRootCa } from "@/modules/signatures/signatures.ca";

async function main() {
  const ca = await ensureRootCa();
  console.info(ca.created ? `Đã tạo Root CA tại ${ca.path}` : `Root CA đã có tại ${ca.path}`);
  const organization = await ensureOrganizationCertificate();
  console.info(
    organization.created
      ? `Đã cấp chứng thư tổ chức, serial ${organization.serialNumber}`
      : `Chứng thư tổ chức đang hiệu lực, serial ${organization.serialNumber}`,
  );
}

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error(error);
    process.exit(1);
  });

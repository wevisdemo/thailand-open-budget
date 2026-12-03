interface OrganizationEmptyStateProps {
  message?: string;
}

export default function OrganizationEmptyState({
  message = "ไม่มีข้อมูลของหน่วยงานนี้ในปีที่เลือก",
}: OrganizationEmptyStateProps) {
  return (
    <section className="bg-ui-01 flex min-h-[400px] items-center justify-center px-[24px] py-[32px]">
      <p className="text-text-01 text-center text-[16px]">{message}</p>
    </section>
  );
}

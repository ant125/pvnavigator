/** Page title of the report; shared by the calculation and the sample page. */
export function ReportTitle() {
  return (
    <div className="min-w-0">
      <h1 className="text-[2rem] font-extrabold leading-[1.08] tracking-[-0.035em] text-ink sm:text-[clamp(2.5rem,4.4vw,3.75rem)] sm:leading-[1.05]">
        Ihre Speicherwert-Analyse
      </h1>
      <p className="mt-2 text-base leading-[1.45] text-ink-secondary sm:text-[1.375rem]">
        Wirtschaftliche Analyse
      </p>
    </div>
  );
}

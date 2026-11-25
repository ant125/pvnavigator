import { reportSourceAnchor, splitCitations } from "@/lib/reportCitations";

export function CitedText({
  text,
  numbers,
}: {
  text: string;
  numbers: Readonly<Record<string, number>>;
}) {
  const parts = splitCitations(text);
  return (
    <>
      {parts.map((part, index) => {
        if (part.type === "text") return <span key={index}>{part.text}</span>;
        const ids = part.ids.filter((id) => numbers[id] != null);
        return (
          <span key={index}>
            [
            {ids.map((id, markIndex) => (
              <span key={id}>
                {markIndex > 0 ? ", " : null}
                <a
                  href={`#${reportSourceAnchor(id)}`}
                  className="text-accent transition-colors hover:text-accent-hover"
                >
                  {numbers[id]}
                </a>
              </span>
            ))}
            ]
          </span>
        );
      })}
    </>
  );
}

import type { ReactNode } from "react";
import { resume } from "@/constants/resume";

const RESUME_PDF = "/resume/Kjartan-Einarsson-Resume.pdf";

/**
 * The About tab: a condensed plain-text résumé. The full résumé is the PDF.
 *
 * On wide screens it is lettered onto the Paper's ruling as the Rail is: Chrome text, one 24px lane per line, and
 * sections one empty lane apart. The frame's top and left sides are heavy rules. The first lane starts on the next
 * heavy rule down (23px of padding, the frame's own pixel making 24), and the text one light square past the next
 * heavy rule across (31px), as a title block cell's text sits in from its edge, so every character fills a square.
 * The dates and the gap after them are 21 characters, 7 heavy squares, so the jobs sit the same square in from a
 * heavy rule. The measure is 24 heavy squares. A link's underline inks the heavy rule under its lane, 7px below the
 * baseline, where a title block cell draws its bottom line.
 *
 * When the frame is too short for it all, it scrolls in lanes: each block snaps to the heavy rule under the frame's
 * top, and the frame is a pixel short of whole lanes inside, so the last lane of padding makes the end of the
 * scroll whole lanes too.
 */
export function About() {
  const { personal, highlights } = resume;
  const links = [
    { label: "email", href: `mailto:${personal.email}` },
    { label: "github", href: personal.github, external: true },
    { label: "linkedin", href: personal.linkedin, external: true },
    { label: "youtube", href: personal.youtube, external: true },
    { label: "résumé (pdf)", href: RESUME_PDF, download: true }
  ];

  return (
    <article className="h-full overflow-y-auto px-4 py-5 wide:snap-y wide:snap-mandatory wide:scroll-pt-[calc(1.5rem-1px)] wide:pt-[calc(1.5rem-1px)] wide:pr-6 wide:pb-6 wide:pl-[calc(2rem-1px)]">
      <div className="max-w-[72ch] space-y-6 *:snap-start">
        <header>
          <h1 className="font-bold">{personal.name}</h1>
          <p className="text-ink-soft">
            {personal.title} · {personal.location}
          </p>
        </header>

        <p>{keepSlashedWords(personal.description)}</p>

        <section aria-labelledby="about-work">
          <h2 id="about-work" className="font-bold">
            work
          </h2>
          <ul className="mt-2 space-y-2 *:snap-start wide:mt-0 wide:space-y-0">
            {highlights.map((job) => (
              <li
                key={`${job.org}-${job.start}`}
                className="grid grid-cols-1 wide:grid-cols-[19ch_minmax(0,1fr)] wide:gap-x-[2ch]">
                <span className="text-ink-soft tabular-nums">
                  {job.start} – {job.end}
                </span>
                <span>
                  {job.role}, {job.org}
                </span>
              </li>
            ))}
          </ul>
        </section>

        <p className="flex flex-wrap">
          {links.map((link, index) => (
            <span key={link.label} className="whitespace-nowrap">
              {index > 0 && (
                <span aria-hidden="true" className="px-[1ch] text-ink-soft">
                  ·
                </span>
              )}
              <a
                href={link.href}
                className="underline decoration-1 underline-offset-[0.4375rem]"
                {...(link.external ? { target: "_blank", rel: "noopener noreferrer" } : {})}
                {...(link.download ? { download: "" } : {})}>
                {link.label}
              </a>
            </span>
          ))}
        </p>
      </div>
    </article>
  );
}

/** Keeps a word joined by a slash, such as CI/CD, on one line: Firefox will otherwise break the line after the slash. */
function keepSlashedWords(text: string): ReactNode[] {
  return text.split(/(\S+\/\S+)/).map((part, index) =>
    index % 2 ? (
      <span key={index} className="whitespace-nowrap">
        {part}
      </span>
    ) : (
      part
    )
  );
}

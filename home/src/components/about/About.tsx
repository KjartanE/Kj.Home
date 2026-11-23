import { resume } from "@/constants/resume";

const RESUME_PDF = "/resume/Kjartan-Einarsson-Resume.pdf";

/** The About tab: a condensed plain-text résumé. The full résumé is the PDF. */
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
    <article className="h-full overflow-y-auto px-4 py-5 text-sm leading-relaxed wide:px-8 wide:py-8">
      <div className="max-w-[68ch] space-y-6">
        <header>
          <h1 className="font-bold">{personal.name}</h1>
          <p className="text-ink-soft">
            {personal.title} · {personal.location}
          </p>
        </header>

        <p>{personal.description}</p>

        <section aria-labelledby="about-work">
          <h2 id="about-work" className="font-bold">
            work
          </h2>
          <ul className="mt-2 space-y-2 wide:space-y-1">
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
                className="underline"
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

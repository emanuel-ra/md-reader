import { propertyValues, type Frontmatter } from "./frontmatter";

/** The document's YAML properties, collapsed by default. */
export default function FrontmatterView({ frontmatter }: { frontmatter: Frontmatter }) {
  const entries = frontmatter.properties ? Object.entries(frontmatter.properties) : null;
  return (
    <details className="frontmatter">
      <summary>Properties{entries ? ` (${entries.length})` : ""}</summary>
      {entries ? (
        <dl>
          {entries.map(([key, value]) => (
            <div key={key}>
              <dt>{key}</dt>
              <dd>
                {propertyValues(value).map((text, i) => (
                  <span key={i} className={Array.isArray(value) ? "property-chip" : undefined}>
                    {text}
                  </span>
                ))}
              </dd>
            </div>
          ))}
        </dl>
      ) : (
        <pre>
          <code>{frontmatter.raw}</code>
        </pre>
      )}
    </details>
  );
}

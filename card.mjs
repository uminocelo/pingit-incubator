// The README card. It is drawn from fixed shapes, a checked GitHub name and an
// element from our own list, never from text that someone wrote.
import { pinmonGenes, pinmonPicture } from "./pinmon-core/index.mjs";

const title = (word) => word[0].toUpperCase() + word.slice(1);
export const elementText = (element) =>
  pinmonGenes.elements.includes(element) && element !== "neutral"
    ? title(element) + " element"
    : "No element yet";
export const body = ({ id, created }) => pinmonGenes.create({ id, created });
export const picture = (person, pose = "idle") =>
  pinmonPicture.svg(
    0,
    body(person),
    person.element ? [person.element] : [],
    pose,
  );
export const eggs = (person) => {
  const genes = body(person);
  return [0, 1, 2, 3].map((cracks) => pinmonPicture.egg(genes, cracks));
};

export function card(person) {
  const name = person ? "@" + person.login : "An egg is waiting";
  const line = person
    ? elementText(person.element)
    : "Hatch it at the Incubator";
  const label = ["Pingit pinmon", name, line].join(" · ");
  const art = person
    ? picture(person)
    : pinmonPicture.egg({
        coat: "#b9b4d8",
        second: "#7f78b8",
        accent: "#ffcb56",
      });
  const size = Math.min(34, Math.floor(620 / name.length));
  return `<svg xmlns="http://www.w3.org/2000/svg" width="540" height="188" viewBox="0 0 540 188" role="img" aria-label="${label}">
<title>${label}</title>
<defs>
<linearGradient id="sky" x2="1" y2="1"><stop stop-color="#45447e"/><stop offset="1" stop-color="#181731"/></linearGradient>
<radialGradient id="halo"><stop stop-color="#a8a2ff" stop-opacity=".42"/><stop offset="1" stop-color="#9286e7" stop-opacity="0"/></radialGradient>
</defs>
<rect width="540" height="188" rx="20" fill="url(#sky)"/>
<circle cx="94" cy="91" r="91" fill="url(#halo)"/>
<path d="M20 157Q140 102 281 146T540 131M3 167Q115 124 258 155T535 145" stroke="#b2abff" stroke-opacity=".22" fill="none"/>
<path fill="#adfff0" d="M33 38h3v9h-3zM30 41h9v3h-9zM147 24h3v9h-3zM144 27h9v3h-9zM486 40h4v4h-4zM505 22h2v2h-2zM148 119h2v2h-2z"/>
<ellipse cx="94" cy="148" rx="44" ry="6" fill="#171632" opacity=".65"/>
${art.replace("<svg ", '<svg x="22" y="21" width="144" height="144" ')}
<g font-family="system-ui, sans-serif">
<text x="190" y="56" font-size="15" letter-spacing="3" font-weight="700" fill="#91f0df">PINGIT  /  PINMON</text>
<text x="189" y="104" font-size="${size}" font-weight="700" fill="#fff">${name}</text>
<text x="190" y="136" font-size="18" fill="#ffdc9c">${line}</text>
</g></svg>`;
}

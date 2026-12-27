import { KINDS, type Kind } from "./types.ts";
import type { Key } from "./layers.ts";
import { IN_ENGLISH, inEnglish, language, tr } from "./i18n.ts";

const COLOUR = { green: "pure green #00FF00", magenta: "pure magenta #FF00FF" };
const ONCE = "Make one picture with the built-in image generation tool, with the attached images as references, before you reply: the picture is the result, not the text. If the tool rejects the call, correct the call and try again; once there is a picture, stop. Run no shell commands.";

/** The figure from photos of the body and, better still, of the face: images come in this order. */
export function figurePrompt(back: boolean, faces: number, note = ""): string {
  const first = back ? 3 : 2;
  const shown = [
    "Image 1 shows the whole person from the front.",
    back ? "Image 2 shows them from behind, and possibly from the side next to it." : "",
    faces ? `Image${faces > 1 ? `s ${first} to ${first + faces - 1} are close-ups` : ` ${first} is a close-up`} of the same head from different sides.` : "",
  ].filter(Boolean).join(" ");
  return `${ONCE}
This is the user's own photo set for their personal wardrobe app. ${shown}
Create one landscape 3:2 image: a turnaround of this same person, four full-body views of equal scale in four equal-width columns, left to right: front, three-quarter, side profile, back.
They wear a plain opaque skin-tight light grey short-sleeve athletic top and opaque skin-tight light grey ankle-length leggings, barefoot, whatever they wear in the photos. Arms straight and held slightly away from the body, about 15 degrees, with narrow visible gaps between arms and torso; legs slightly apart.
Build, height and body proportions come from ${back ? "images 1 and 2" : "image 1"}; copy the outline of the body in them: width of shoulders, waist, hips, knees, calves and ankles, and the line of the belly in profile. Neither flatter nor add weight: do not make the person heavier, slimmer or more muscular than there. The tight clothes do not add volume.
${note ? `The user looked at an earlier result and says about their build: ${JSON.stringify(note)}\n` : ""}${faces ? "Face, beard, hairstyle, hair colour and glasses come from the close-ups, exactly: they decide wherever image 1 is unclear or something covers the face. " : "Keep the face and hair exactly as in the photo. "}They look freshly groomed, as on the day after the barber: the same hairstyle, length on top and colour, only the sides, nape and neckline neatly trimmed; the same beard, evenly trimmed with clean lines on cheeks and neck, no stray hairs. If there is no beard, there is none. This changes nothing about the face itself.
A phone, watch or bracelets in the photos are not part of the person: hands are empty. Photos may be mirror selfies or taken with a wide lens close up: correct for that distortion, the head has a natural size for the body.
The backdrop is flat ${COLOUR.green}, with no shadows, floor, gradients or green reflections. Head and feet fully visible, no text, no dividers, nobody near a column edge. Photorealistic, soft even light.
Then reply: done.`;
}

const CHIN = "The person's identity does not change: same face, eyes, brows, nose, mouth, ears, skin and the same glasses.";

/** Four haircuts with beards to choose from, on the user's own face. */
export const stylesPrompt = (faces: number, wish: string, known: string[] = []) => `${ONCE}
This is the user's own photo set for their personal wardrobe app: they are thinking about a new haircut and beard and want to see them on themselves before going to the barber. Image 1 is a sheet with the head of their avatar in natural proportions: front, three-quarter, side, back.${faces ? ` The next ${faces} image${faces > 1 ? "s are close-up photos" : " is a close-up photo"} of the same real head: they decide on the likeness, hair colour, density and hairline.` : ""}
First look at the shape of the face, the hairline, the density and wave of the hair and where the beard grows, as a good barber would. Then pick four clearly different combinations of haircut and facial hair (beard, moustache, stubble or clean shave) that suit this person, that this hair can really do, and that a barber can cut today from the present length. No beard longer than now, no hair below the collar.
${known.length ? `They already have these: ${known.join("; ")}. Offer four others, each different from all of these in the haircut and in the facial hair.\n` : ""}${wish ? `The user's wish: ${JSON.stringify(wish)}\n` : ""}Make one landscape 3:2 image divided into a 2 by 2 grid of equal cells without lines or gaps: in each cell the same person from the front, head and shoulders, centred, whole head visible with some space above, looking into the camera, in a plain light grey crew-neck T-shirt, each with one of the four combinations. ${CHIN} Same size, light and expression in all four, plain light grey background, no text. Photorealistic, real skin and hair, no beautifying.
Then reply with JSON: styles are the four combinations in the order top left, top right, bottom left, bottom right; name is a short ${IN_ENGLISH[language()]} name of haircut and beard, up to 6 words, as one would say it to a barber; reason is one plain ${IN_ENGLISH[language()]} sentence, up to 20 words, on what it does for this very face, honest also about drawbacks; best is the index (0 to 3) of the one you would advise.`;

export const stylesSchema = {
  type: "object", additionalProperties: false, required: ["styles", "best"],
  properties: {
    styles: { type: "array", minItems: 4, maxItems: 4, items: { type: "object", additionalProperties: false, required: ["name", "reason"], properties: { name: { type: "string" }, reason: { type: "string" } } } },
    best: { type: "integer", minimum: 0, maximum: 3 },
  },
};

/** The chosen haircut on all four sides of the head. */
export const headsPrompt = (faces: number) => `${ONCE}
This is the user's own avatar for their personal wardrobe app. Image 1 is a sheet, landscape 3:2, with four equal columns showing head and torso: front, three-quarter, side facing the viewer's right, back. Image 2 shows the same person from the front with the haircut and beard they chose.${faces ? ` The next ${faces} image${faces > 1 ? "s are close-up photos" : " is a close-up photo"} of the same real head, with the old haircut: use them only for the likeness.` : ""}
Edit image 1: give the person the haircut and facial hair of image 2 in all four views, consistently: the same length on top, sides and nape, the same parting and fringe, the same beard line. ${CHIN}
Keep everything else in image 1 pixel for pixel: the size of each head from chin to crown, its position, direction and tilt, the neck, the grey top, arms, columns and framing. Lenses are clear, without reflections.
The backdrop is ${`flat ${COLOUR.green}`}, without shadows or green reflections on hair and skin. Photorealistic, sharp, soft even light.
Then reply: done.`;

/** The real head as it is today, from new close-ups, on the figure that is already there. */
export const newHeadPrompt = (faces: number) => `${ONCE}
This is the user's own avatar for their personal wardrobe app. Image 1 is a sheet, landscape 3:2, with four equal columns showing head and torso: front, three-quarter, side facing the viewer's right, back. ${faces > 1 ? `Images 2 to ${faces + 1} are new close-up photos` : "Image 2 is a new close-up photo"} of the same person's real head, taken today, after a haircut or another change.
Edit image 1: bring the head up to date in all four views, consistently. Face, haircut, hair colour, hairline, beard or its absence, and glasses or their absence come from the new photos, exactly, and win over image 1 wherever they differ. What the photos do not show, such as the back of the head, follows naturally from the haircut in them. Correct for the distortion of a phone held close. No beautifying.
Keep everything else in image 1 pixel for pixel: the size of each head from chin to crown, its position, direction and tilt, the neck, the grey top, arms, columns and framing. Lenses are clear, without reflections.
The backdrop is ${`flat ${COLOUR.green}`}, without shadows or green reflections on hair and skin. Photorealistic, sharp, soft even light.
Then reply: done.`;

export const layerPrompt = (key: Key, kind: Kind | null, fit: boolean, back = false, note = "") => `${ONCE}
Image 1 is a sheet with four views of a person, the base of a dress-up game. Image 2 is a photo of one garment, pair of shoes or accessory; ignore anything else in that photo.${kind ? ` The user keeps it on the shelf "${inEnglish(KINDS[kind].title)}".` : ""}
Make the clothing layer for the sheet: same canvas, size and framing, showing ONLY this item as worn by the person, in the same four positions, at exactly the same scale and pose as the bodies in image 1, so that it can be laid over image 1 pixel for pixel. It must cover the body part it is worn on completely.
${size(fit ? 3 : null)}${behind(back ? fit ? 4 : 3 : null)}${remark(note)}
Do not draw the person: no skin, head, hair, hands, feet or grey base clothes. The neck opening is empty backdrop: leave out the places where the head or neck hide the item, including the inside back of a collar or hood seen behind the neck in the front and three-quarter views.
If the item is trousers, shorts or a skirt, draw it whole, without cut-outs where hands or arms pass in front of it.
Everything that is not the item is flat ${COLOUR[key]}, without shadows or gradients.
Reproduce colour, print, logo, cut and fabric exactly as in the photo. Photorealistic, soft even light.
Then reply with JSON: kind is the shelf of the closet it belongs to (tshirt also covers tank tops, longsleeve is a T-shirt with long sleeves, sweater covers hoodies and sweatshirts, hat covers caps, bucket hats and beanies, accessory covers glasses, watches, bracelets, belts and bags), name is a short ${IN_ENGLISH[language()]} name with its colour, for example ${JSON.stringify(tr("Синяя худи"))}.`;

/** Clothes are shown in their real size, not in the size that would look best. */
const size = (fit: number | null) => `Keep the true size of the item: length, width and looseness as they really are, short if it is short, long if it is long, not corrected to a "good fit". Judge by its proportions in the photo. The cloth is as thin or thick as there: no padding, and no folds, puffed sleeves or bunching at the cuffs and hem that the photos do not show.${fit
  ? ` Image ${fit} shows this same item worn by this very person, and it decides: every hem and cuff ends at the same point of the body as there (above or below the waist, on the hip, at the wrist, at the ankle), and it is as loose or tight as there. Ignore the other clothes in it. It is often a mirror selfie, where left and right are swapped and text is reversed, or filmed from low down, which makes the legs look longer and the top higher or lower than it is: go by the navel, hips, crotch and wrists. Take from it only size and fit. On which side a logo, pocket or zip is, and how text reads, comes from image 2 alone.` : ""}`;

/** What the garment looks like from behind, when there is a photo of that. */
const behind = (image: number | null) => image ? `\nImage ${image} shows the back of this same item: draw the fourth view, the back, from it. Its logos and details are in the same place and on the same side as there, small if they are small, and appear in no other view; what image 2 shows on the front is not on the back.` : "";

/** The user's own words about the garment. */
const remark = (note: string) => note ? `\nThe user knows this item and says, and this goes before anything guessed from the photos: ${JSON.stringify(note)}` : "";

const SHEET = "Image 1 is a sheet with four views of one person, the base of a dress-up game: the user's own figure for their personal wardrobe app.";
const KEEP = "Reproduce colour, print, logo and cut exactly as in the photo, without a tint from the backdrop. Photorealistic, soft even light.\nThen reply: done.";

/** The person really wearing one garment. "head" is for hats and glasses, "feet" for shoes, "lower" for shorts and skirts,
 * "long" for trousers, "outer" for jackets and coats. */
export type Part = "upper" | "outer" | "whole" | "head" | "feet" | "socks" | "lower" | "long";
export const liningOf = (key: Key): Key => key === "green" ? "magenta" : "green";
export function wornPrompt(key: Key, part: Part, fit: boolean, back = false, note = ""): string {
  const flat = `flat ${COLOUR[key]}, without shadows or gradients`;
  const same = "same face, hair, neck, arms, hands, pose, scale and position of every view, pixel for pixel";
  const rear = behind(back ? 3 + Number(part === "long") + Number(fit) : null) + remark(note);
  const worn = (fit ? " Image 3 shows it worn by this very person: take from it only its size and how high it sits. It is often a mirror selfie with left and right swapped, and one shoe may be off; ignore everything else in it." : "") + rear;
  if (part === "head") return `${ONCE}
${SHEET} Image 2 is a photo of a hat, glasses or another thing worn on the head; ignore anything else in it.
Edit image 1 so that the person really wears it in all four views, the way people do. A hat is pulled down over the crown so that the hair is pressed under it, with the brim just above the eyebrows; eyes and ears stay visible and hair shows only below the rim.${worn}
Change nothing else: ${same}, same clothes.
The backdrop is ${flat}. ${KEEP}`;
  if (part === "feet") return `${ONCE}
${SHEET} Image 2 is a photo of a pair of shoes; ignore anything else in it.
Edit image 1 so that the person really wears these shoes in all four views, instead of being barefoot. Each shoe is on the foot that is there now: same place, direction and ground line, sized for a normal foot of this person, not larger. The heel of the shoe is right under the heel of the leg, the ankle goes down into the shoe, laces are tied.${worn}
Change nothing else: ${same}, same grey clothes.
The backdrop is ${flat}. ${KEEP}`;
  if (part === "socks") return `${ONCE}
${SHEET} Image 2 is a photo of a pair of socks; ignore anything else in it.
Edit image 1 so that the person really wears these socks in all four views, without shoes: on the feet that are there now, same place, direction and ground line, pulled up over the grey leggings to the height such socks really have, snug and with small natural folds at the ankle.${worn}
Change nothing else: ${same}, same grey clothes.
The backdrop is ${flat}. ${KEEP}`;
  if (part === "long") return `${ONCE}
${SHEET} Image 2 is a photo of trousers; ignore anything else in it. Image 3 shows the same trousers alone on the same sheet: take their cut from there, exactly as wide or narrow at the thigh, knee and hem. Do not flare or widen them.
Edit image 1 so that the person really wears these trousers in all four views: at the natural waist, on the legs of this person, with natural folds. The grey top is tucked into them. The grey leggings are gone completely.
On the feet, where the bare feet are now, are plain low sneakers of a normal size for this person, coloured completely flat ${COLOUR[liningOf(key)]}: upper, laces and sole, without shading.
${size(fit ? 4 : null)}${rear}${fit ? "" : " If the length is not clear, the hem rests on the top of the shoe with one small fold in front and ends above the sole at the heel. The front half of each shoe and the whole sole are clearly visible, as in a good fashion photo."}
Change nothing else: ${same}.
The backdrop is ${flat}, also between the legs. ${KEEP}`;
  if (part === "lower") return `${ONCE}
${SHEET} Image 2 is a photo of shorts or a skirt; ignore anything else in it.
Edit image 1 so that the person really wears it in all four views, at the natural waist. ${size(fit ? 3 : null)}${rear} It replaces the grey leggings completely: below its hem are bare natural legs with real skin, the same skin tone as the arms, down to the bare feet. No trace of leggings or their cuffs.
Change nothing else: ${same}, same grey top, same feet.
Everything that is not the person or the garment is ${flat}. ${KEEP}`;
  return `${ONCE}
${SHEET} Image 2 is a photo of one garment; ignore anything else in it.
Edit image 1 so that the person really wears this garment, naturally: a real collar around the neck, natural folds, the same in all four views. ${size(fit ? 3 : null)}${rear} It replaces the grey ${part === "whole" ? "top and leggings" : "top"} completely.
Everything else stays exactly as in image 1: ${same}.
${part === "whole" ? "Bare legs and bare feet where the garment does not cover them." : "Below the hem of the garment draw nothing: no legs, leggings or feet, only the hands that hang beside it."}
${part === "outer" ? `Under it the person wears a plain crew-neck T-shirt of flat ${COLOUR[liningOf(key)]}, evenly coloured without folds. It shows only where the garment is open, as in the photo: if the garment is closed up to the neck, nothing of it shows. No bare chest.\n` : ""}Everything that is not the person or the garment is ${flat}. ${KEEP}`;
}

export const layerSchema = {
  type: "object",
  additionalProperties: false,
  required: ["kind", "name"],
  properties: { kind: { type: "string", enum: Object.keys(KINDS) }, name: { type: "string" } },
};

export const lookPrompt = (count: number, key: Key, flat = false) => `${ONCE}
Image 1 shows four views of one person in one outfit, put together from several pictures. The other images are photos of those ${count} items, one per image or all on one sheet. This is the user's own photo for their personal wardrobe app.
Redraw image 1 as a real studio photo with the same canvas, columns, poses, scale, face and build. A top that is tucked in stays tucked in, ${flat ? "flat, with the whole waistband in sight" : "with its soft fold over the waistband"}. Only clean up what the assembly gets wrong: seams, edges, how garments overlap, folds and fit, trouser hems falling on the shoes. Keep every garment's colour, print, logo and cut exactly as in its photo. Add no other items.
Hair is only where image 1 shows it: under a hat it is pressed flat, and nothing sticks out above or in front of the hat.
Flat ${COLOUR[key]} backdrop, no shadows, no floor, no text, no dividers, nobody near a column edge.
Then reply: done.`;

const TURN = [
  `front, 0 degrees; 30 degrees, turned slightly to the viewer's right; 60 degrees, turned further to the viewer's right but still showing both eyes and part of the chest; 90 degrees, exact side profile facing the viewer's right`,
  `120 degrees, seen from behind and the side, face just hidden, chest pointing away and to the viewer's right; 150 degrees, almost the back, turned slightly to the viewer's right; 180 degrees, exact back; 210 degrees, almost the back, turned slightly to the viewer's left`,
  `240 degrees, seen from behind and the side, face just hidden, chest pointing away and to the viewer's left; 270 degrees, exact side profile facing the viewer's left; 300 degrees, turned to the viewer's left but still showing both eyes and part of the chest; 330 degrees, turned slightly to the viewer's left`,
];
/** One prompt per sheet of the full turn. */
export const spinPrompts = (key: Key) => TURN.map((angles) => `${ONCE}
The attached image is a sheet with four views of one person in one outfit: front (0 degrees), three-quarter (45), side (90, facing the viewer's right) and back (180). This is the user's own photo for their personal wardrobe app.
Create one landscape 3:2 image with four new frames of a turntable of exactly this person in exactly this outfit, in four equal-width columns, left to right: ${angles}.
The person stands still like a statue on a slowly rotating platform and the camera does not move: same upright pose, same arm position, same scale, same head height and same foot line in every frame, head turned together with the body. Keep face, hair, build and every garment, logo, zip and pocket consistent with the sheet.
Flat ${COLOUR[key]} backdrop, no shadows, no floor, no text, no dividers, nobody near a column edge. Photorealistic, soft even light.
Then reply: done.`);

/** Up to four garments hanging in the closet, in one picture to save the plan's limits. */
export const hangPrompt = (count: number, key: Key) => `${ONCE}
The attached images show ${count} piece${count > 1 ? "s" : ""} of clothing, one per image, in order. Draw them hanging in a wardrobe, as in a real photo taken straight from the front: one landscape 3:2 image, 4 equal-width columns, one item per column, left to right in the order of the images.${count < 4 ? " Columns without an item stay empty backdrop." : ""}
Each item hangs on a hanger by its own weight. There is no body inside: shoulders rest on the hanger and slope with it, the chest is flat, sleeves hang straight down close to the sides, the cloth falls in soft vertical folds. A jacket or coat hangs closed or slightly open, with its inside visible at the neck; a hood falls to the back. Trousers and skirts hang full length by the waistband from a clip hanger, shorts too: a straight horizontal wooden bar, never the sloping shoulder shape, with a thin steel rod and two steel clips below it.
All hangers are the same: slim, light natural wood with a thin brushed steel hook; the clip hanger is the same wood and steel. The full hook is visible above every item, open to the left, its top at exactly the same height in all columns, near the upper edge. Hangers are all the same size, so the items keep their real sizes next to each other: a coat is longer than a shirt.
Reproduce colour, print, logo, cut and fabric of every item exactly as in its photo. Nothing touches a column edge.
Do not draw a rail. The backdrop, also inside the hook and between hanger and cloth, is flat ${COLOUR[key]}, without shadows or gradients. Photorealistic, soft even light. Then reply: done.`;

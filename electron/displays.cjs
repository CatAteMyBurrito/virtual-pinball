// Decides which screen shows the playfield and which shows the score.
// Best hint: a portrait screen. Next: the larger one, as in cabinets where Windows
// reports both screens as landscape although the one in the table is mounted upright.
const pixels = (d) => d.bounds.width * d.bounds.height * (d.scaleFactor ?? 1) ** 2;

function assignDisplays(displays, primaryId, swap) {
  if (displays.length === 0) return { playfield: null, score: null };
  if (displays.length === 1) return { playfield: displays[0], score: null };
  const portrait = displays.filter((d) => d.bounds.height > d.bounds.width);
  // Same size: assume Windows' main screen is the score screen.
  const bySize = [...displays].sort((a, b) => pixels(b) - pixels(a) || (a.id === primaryId) - (b.id === primaryId));
  const playfield = portrait.length === 1 ? portrait[0] : bySize[0];
  const others = displays.filter((d) => d !== playfield);
  const score = others.find((d) => d.id === primaryId) ?? others[0];
  return swap ? { playfield: score, score: playfield } : { playfield, score };
}
// Automatic rotation: with two screens, a landscape playfield screen is mounted upright.
// A single landscape screen is a normal PC and stays as it is.
function playfieldRotation(setting, { playfield, score }) {
  if (setting !== 'auto') return setting;
  return score && playfield.bounds.width > playfield.bounds.height ? 270 : 0;
}
module.exports = { assignDisplays, playfieldRotation };

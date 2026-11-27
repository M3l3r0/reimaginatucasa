import { styleById, levelById } from './styles.js';

// Cambia esta versión si modificas los prompts: invalida la caché de resultados.
export const PROMPT_VERSION = 3;

export const CLASSIFY_PROMPT = `You are helping a home buyer browsing a real-estate listing photo.
Classify this photo. Answer ONLY with JSON matching the schema.
- kind:
  "interior" = an indoor room of a home (living room, bedroom, kitchen, bathroom, dining room, office, hallway, attic, basement, garage converted...)
  "outdoor_space" = a private terrace, balcony, patio, garden, rooftop or pool area that could be furnished
  "facade" = building exterior, façade, street, entrance of the building, common areas
  "floorplan" = floor plan, drawing, map, diagram or document
  "other" = views from the window, landscape, details/close-ups, people, logos, text, anything else
- room: short English name of the room or space (e.g. "living room", "kitchen", "bathroom", "bedroom", "terrace"), or "" if not applicable
- empty: true if the space has little or no furniture
- condition: "dated", "average" or "renovated" — the state of finishes`;

export const CLASSIFY_SCHEMA = {
  type: 'OBJECT',
  properties: {
    kind: { type: 'STRING', enum: ['interior', 'outdoor_space', 'facade', 'floorplan', 'other'] },
    room: { type: 'STRING' },
    empty: { type: 'BOOLEAN' },
    condition: { type: 'STRING', enum: ['dated', 'average', 'renovated'] },
  },
  required: ['kind', 'room', 'empty'],
};

/** Decide si una foto clasificada merece transformarse. */
export function shouldProcess(cls, settings) {
  if (!cls) return { ok: true };
  if (cls.kind === 'interior') return { ok: true };
  if (cls.kind === 'outdoor_space') {
    return settings.includeOutdoor ? { ok: true } : { ok: false, reason: 'Exterior (desactivado en opciones)' };
  }
  const reasons = {
    facade: 'Fachada o zona común',
    floorplan: 'Plano',
    other: 'No es una estancia',
  };
  return { ok: false, reason: reasons[cls.kind] || 'No es una estancia' };
}

export function buildPrompt(settings, cls) {
  const style = styleById(settings.style);
  const level = levelById(settings.level);
  const styleText =
    style.id === 'custom'
      ? (settings.customStyle || '').trim() || STYLE_FALLBACK
      : style.prompt;

  const outdoor = cls?.kind === 'outdoor_space';
  const room = (cls?.room || '').trim() || (outdoor ? 'outdoor space' : 'room');
  const empty = !!cls?.empty;

  const lines = [];
  lines.push(
    'You are an award-winning interior designer and architectural photographer doing high-end virtual staging for a real-estate listing.',
    `Edit the provided photo of a ${room} so it shows the very same space ${empty ? 'fully furnished and decorated' : 'beautifully redecorated'} in this style: ${styleText}.`,
    '',
    'STRICT RULES — the property itself must stay identical and recognisable:',
    '- Same camera position, lens, framing, perspective and composition. Output the full frame, not a crop.',
    '- Same architecture: walls, room shape, ceiling height, beams, columns, stairs, windows, doors, radiators and sockets in their exact positions and sizes. Never add, remove, move or resize windows, doors or walls.',
    '- Same view through the windows and the same natural light direction and time of day.',
    `- ${outdoor ? OUTDOOR_LEVEL[level.id] || OUTDOOR_LEVEL.decor : level.prompt}`,
    '- Remove clutter, personal belongings, people, cables and worn or dated loose furniture.',
    '- Furniture must be realistically scaled to the room, leave natural circulation space and never block doors or windows.',
    '- Photorealistic professional interior photograph: natural soft light, correct shadows and reflections, accurate materials, no CGI or illustration look.',
    '- Do not add any text, watermark, logo, frame, split screen or before/after collage.'
  );

  if (outdoor) {
    lines.push('- This is an outdoor space: furnish it with weather-proof outdoor furniture, planters, outdoor rugs, soft lighting and greenery suited to the style. Keep the surroundings and views unchanged.');
  } else if (/kitchen|cocina/i.test(room)) {
    lines.push('- Kitchen: keep the appliance positions and plumbing locations; style the counters minimally (a few curated items), add stools or a dining set only if space allows.');
  } else if (/bath|aseo|baño/i.test(room)) {
    lines.push('- Bathroom: keep sanitary fixtures in place; add towels, mirror styling, plants, soft lighting and spa-like accessories.');
  }
  if (empty) {
    lines.push(`- The space is empty: add a complete, coherent and well-proportioned furniture layout appropriate for a ${room}.`);
  }
  const notes = (settings.notes || '').trim();
  if (notes) {
    lines.push('', `Personal preferences of the future owner (follow them when compatible with the rules above): ${notes}`);
  }
  lines.push('', 'Return only the edited photograph.');
  return lines.join('\n');
}

const OUTDOOR_LEVEL = {
  decor: 'Keep paving, railings, walls, pergolas, pool and built-in elements exactly as they are. Change only furniture, planters, textiles, lighting and decoration.',
  light: 'Keep paving, railings and structure. You may repaint walls, add awnings or shading, lighting and planters in addition to furniture.',
  full: 'You may replace paving, wall finishes, railings, shading and landscaping, but the structure, size and surroundings stay exactly the same.',
};

const STYLE_FALLBACK ='timeless warm contemporary interior design with natural materials and a calm neutral palette';

const ASPECTS = ['1:1', '2:3', '3:2', '3:4', '4:3', '4:5', '5:4', '9:16', '16:9', '21:9'];

export function nearestAspect(w, h) {
  if (!w || !h) return null;
  const r = w / h;
  let best = null;
  let bestDiff = Infinity;
  for (const a of ASPECTS) {
    const [x, y] = a.split(':').map(Number);
    const diff = Math.abs(Math.log(r / (x / y)));
    if (diff < bestDiff) {
      bestDiff = diff;
      best = a;
    }
  }
  return best;
}

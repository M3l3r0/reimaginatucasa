// Catálogo de estilos, niveles de intervención y modelos conocidos.
// Los textos que ve el usuario están en español; los prompts van en inglés
// porque los modelos de imagen siguen mejor las instrucciones en ese idioma.

export const STYLES = [
  {
    id: 'auto',
    name: 'A criterio del diseñador',
    emoji: '✨',
    swatch: ['#e9e2d6', '#b08d6a', '#5b6b5a'],
    prompt:
      'timeless warm contemporary design chosen by a top interior designer to suit this exact architecture and light: natural materials (oak, linen, wool, stone), a calm neutral palette with one or two muted accent colours, a few curated statement pieces, layered warm lighting and some healthy plants. Elegant and liveable, never kitsch',
  },
  {
    id: 'nordico',
    name: 'Nórdico',
    emoji: '🌲',
    swatch: ['#f4f1ec', '#d8cbb8', '#8a9a8e'],
    prompt:
      'Scandinavian / Nordic style: light oak and birch wood, white and warm grey tones, linen and wool textiles, simple functional furniture with soft rounded shapes, sheepskin and knitted throws, paper and opal glass lamps, cosy hygge atmosphere and green plants',
  },
  {
    id: 'japandi',
    name: 'Japandi',
    emoji: '🍵',
    swatch: ['#ede6da', '#a68a64', '#3d3a35'],
    prompt:
      'Japandi style: Japanese minimalism blended with Scandinavian warmth; low-profile furniture in natural and dark-stained wood, rice-paper lanterns, earthy neutral palette (sand, clay, charcoal), handmade ceramics, linen, bonsai or sculptural branches, perfectly uncluttered and serene',
  },
  {
    id: 'mediterraneo',
    name: 'Mediterráneo',
    emoji: '🌊',
    swatch: ['#f7f3ea', '#c96f45', '#3b6e8f'],
    prompt:
      'modern Mediterranean style: chalky white surfaces, terracotta and warm sand tones with touches of olive green and sea blue, natural fibres (jute, rattan, wicker, raffia), linen slipcovered sofa, rustic wood, handmade ceramics, olive trees in pots, relaxed Spanish coastal villa atmosphere',
  },
  {
    id: 'moderno',
    name: 'Moderno minimalista',
    emoji: '◻️',
    swatch: ['#f2f2f0', '#9a9a96', '#1f1f1f'],
    prompt:
      'modern minimalist style: clean lines, neutral palette of white, greige and soft grey with crisp black accents, low sleek sofa, sculptural designer lighting, large abstract art, integrated storage, very few carefully chosen objects, gallery-like calm',
  },
  {
    id: 'midcentury',
    name: 'Mid-century',
    emoji: '🪑',
    swatch: ['#efe4cf', '#9c5a2e', '#2f6b6b'],
    prompt:
      'mid-century modern style: walnut and teak furniture with tapered legs, iconic 1950s-60s inspired pieces (no brand logos), mustard, teal and burnt orange accents, globe and arc floor lamps, geometric rug, warm retro yet fresh atmosphere',
  },
  {
    id: 'industrial',
    name: 'Industrial',
    emoji: '🏭',
    swatch: ['#d9d4cc', '#7a5c44', '#2b2b2b'],
    prompt:
      'refined industrial loft style: black steel and metal details, cognac leather, reclaimed wood, concrete-look and raw textures in accessories, vintage factory pendant lights with warm Edison bulbs, open shelving, moody but welcoming',
  },
  {
    id: 'boho',
    name: 'Boho chic',
    emoji: '🌿',
    swatch: ['#f1e6d6', '#c27c4e', '#6f7d4f'],
    prompt:
      'boho chic style: layered textiles and vintage kilim rugs, rattan and cane furniture, macramé, floor cushions, lots of lush plants, warm earthy terracotta and ochre palette, eclectic handmade decor, relaxed and joyful',
  },
  {
    id: 'clasico',
    name: 'Clásico contemporáneo',
    emoji: '🏛️',
    swatch: ['#f3efe8', '#b89b6e', '#2e3a4a'],
    prompt:
      'Parisian classic-contemporary style: elegant upholstered furniture, velvet and bouclé, brushed brass, marble accents, antique-inspired mirrors and chairs mixed with modern art, soft cream and navy palette, sophisticated and timeless',
  },
  {
    id: 'lujo',
    name: 'Lujo silencioso',
    emoji: '🤍',
    swatch: ['#efe9e1', '#c9b59a', '#6b5e50'],
    prompt:
      'quiet luxury style: travertine and natural stone, bouclé and cashmere textures, warm beige and taupe tonal palette, sculptural curved furniture, hidden indirect lighting, high-end yet understated hotel-suite feel',
  },
  {
    id: 'custom',
    name: 'Personalizado',
    emoji: '🎨',
    swatch: ['#ffffff', '#ff7a59', '#6c5ce7'],
    prompt: '',
  },
];

export const LEVELS = [
  {
    id: 'decor',
    name: 'Solo decorar',
    hint: 'Muebles, textiles y decoración. Suelos, paredes, cocina y baño se mantienen.',
    prompt:
      'Keep the existing flooring, wall finishes, kitchen cabinetry and appliances, bathroom fixtures and tiles, and built-in elements exactly as they are. Change only movable furniture, textiles, rugs, curtains, art, plants, lamps and accessories.',
  },
  {
    id: 'light',
    name: 'Lavado de cara',
    hint: 'Además: pintura, lámparas, cortinas y pequeños acabados.',
    prompt:
      'Keep the existing flooring, kitchen layout and bathroom layout. You may repaint the walls, update light fixtures, curtains and door/cabinet hardware and colours, in addition to replacing the furniture and decoration.',
  },
  {
    id: 'full',
    name: 'Reforma integral',
    hint: 'También suelos, cocina, baño y acabados. La estructura no se toca.',
    prompt:
      'This is a full renovation: you may replace flooring, wall finishes, kitchen cabinets and countertops, bathroom tiles and sanitary fixtures, lighting and all furniture. However the structure (walls, room shape, ceiling, windows, doors and their positions) must stay exactly the same.',
  },
];

// Modelos de imagen conocidos en la Gemini API. "Detectar modelos" en
// Opciones consulta la lista real de tu cuenta, por si Google añade nuevos.
// Los costes son orientativos (USD por imagen ~1K) y editables en Opciones.
export const KNOWN_MODELS = [
  { id: 'gemini-3.1-flash-image', label: 'Nano Banana 2 (Gemini 3.1 Flash Image) — recomendado', cost: 0.067, sizes: true },
  { id: 'gemini-3-pro-image', label: 'Nano Banana Pro (Gemini 3 Pro Image) — máxima calidad', cost: 0.134, sizes: true },
  { id: 'gemini-3.1-flash-lite-image', label: 'Nano Banana 2 Lite (Gemini 3.1 Flash-Lite Image) — económico', cost: 0.02, sizes: true },
  { id: 'gemini-2.5-flash-image', label: 'Nano Banana (Gemini 2.5 Flash Image) — legado', cost: 0.039, sizes: false },
];

// Si el modelo elegido no existe en la cuenta (404), se prueban estos en orden.
export const MODEL_FALLBACKS = [
  'gemini-3.1-flash-image',
  'gemini-3.1-flash-image-preview',
  'gemini-3-pro-image',
  'gemini-3-pro-image-preview',
  'gemini-2.5-flash-image',
];

export function modelInfo(id) {
  return (
    KNOWN_MODELS.find((m) => m.id === id) ||
    KNOWN_MODELS.find((m) => id && id.startsWith(m.id)) || {
      id,
      label: id,
      cost: 0.05,
      sizes: !/2\.5|2\.0/.test(id || ''),
    }
  );
}

export function styleById(id) {
  return STYLES.find((s) => s.id === id) || STYLES[0];
}

export function levelById(id) {
  return LEVELS.find((l) => l.id === id) || LEVELS[0];
}

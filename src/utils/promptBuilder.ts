import type { AiStylePreset } from '../types/sheet';

export interface ManualRpgIconPromptInput {
  skillName: string;
  rawText: string;
  instructions: string;
  stylePreset: AiStylePreset;
  hasReferenceImages: boolean;
}

export interface ApiRpgIconPromptInput {
  skillName: string;
  rawText: string;
  instructions: string;
  stylePreset: AiStylePreset;
  referenceCount: number;
}

/**
 * Construit un prompt optimisé en français pour un assistant conversationnel
 * (ex. Gemini Web / Nano Banana) afin d'obtenir une icône RPG carrée 1:1 sans texte ni bordure.
 */
export function buildManualRpgIconPrompt(
  input: ManualRpgIconPromptInput
): string {
  const styleLine =
    input.stylePreset === 'shinobi-ink'
      ? 'Direction artistique : Style Parchemin Shinobi — illustration stylisée à l’encre et au lavis (sumi-e / aquarelle), contours nets, couleurs franches et contrastées, très lisible même en miniature.'
      : input.stylePreset === 'dark-fantasy'
        ? 'Direction artistique : Style Grimoire Dark Fantasy — peinture digitale RPG haute qualité, éclairage dramatique, contraste élevé, fond sombre atmosphérique faisant ressortir un motif central iconique.'
        : 'Direction artistique : Style libre — illustration soignée et expressive à fort contraste, composition centrée et lisible en miniature, en suivant fidèlement les instructions personnalisées ci-dessous.';

  const skillName = input.skillName.trim();
  const rawText = input.rawText.trim();
  const instructions = input.instructions.trim();

  const lines: string[] = [
    'Génère une image carrée (format 1:1) représentant une icône de compétence RPG centrée.',
    'Exigences de composition :',
    '- Motif central fort, immédiatement reconnaissable, très lisible en petit format (56×56 px) avec un éclairage net et un contraste élevé.',
    '- Illustration plein cadre bord à bord (square 1:1).',
    '- RÈGLES STRICTES : AUCUN texte, AUCUNE lettre, AUCUN chiffre, AUCUN filigrane et AUCUN cadre ni bordure métallique autour de l’image (le cadre est déjà ajouté par la fiche).',
    styleLine,
  ];

  if (skillName) {
    lines.push(`Nom de la compétence : ${skillName}`);
  }

  if (rawText) {
    const firstLine = rawText.split('\n')[0]?.trim() ?? '';
    const isExactDuplicate =
      Boolean(skillName) &&
      rawText.toLowerCase() === skillName.toLowerCase() &&
      firstLine.toLowerCase() === skillName.toLowerCase();
    if (!isExactDuplicate) {
      lines.push(`Description / concept :\n${rawText}`);
    }
  }

  if (instructions) {
    lines.push(`Instructions personnalisées :\n${instructions}`);
  }

  if (input.hasReferenceImages) {
    lines.push(
      'Inspire-toi des images de référence jointes pour le style, la palette de couleurs ou le motif principal.'
    );
  }

  return lines.join('\n\n');
}

/**
 * Construit le prompt optimisé utilisé par les appels API directs navigateur (Gemini / OpenAI / Cloudflare).
 */
export function buildApiRpgIconPrompt(input: ApiRpgIconPromptInput): string {
  const styleDirection =
    input.stylePreset === 'shinobi-ink'
      ? 'Visual style: stylized anime / shinobi RPG ability icon, crisp expressive sumi-e ink brush strokes with vibrant elemental washes, bold colors, clean dynamic focal silhouette on an atmospheric background.'
      : input.stylePreset === 'dark-fantasy'
        ? 'Visual style: rich dark-fantasy RPG ability icon digital painting, dramatic chiaroscuro rim lighting, luminous arcane or elemental effects against a deep dark atmospheric background.'
        : 'Visual style: follow the user art direction closely while maintaining crisp tabletop RPG ability icon readability.';

  const lines: string[] = [
    'Generate a single square 1:1 RPG ability/skill icon artwork.',
    'Composition requirements:',
    '- Centered, bold, immediately recognizable iconic motif with strong contrast and clear silhouette.',
    '- Designed to remain crisp and legible even when scaled down to 56x56 pixels.',
    '- Full-bleed edge-to-edge artwork filling the entire square canvas.',
    '- STRICT PROHIBITIONS: NO text, NO letters, NO numbers, NO UI badges, NO watermarks, and ABSOLUTELY NO border, bezel, or ornamental frame around the edges.',
    styleDirection,
  ];

  if (input.skillName.trim()) {
    lines.push(`Skill name: ${input.skillName.trim()}`);
  }
  if (input.rawText.trim()) {
    lines.push(`Skill concept / lore:\n${input.rawText.trim()}`);
  }
  if (input.instructions.trim()) {
    lines.push(`Additional artistic instructions:\n${input.instructions.trim()}`);
  }
  if (input.referenceCount > 0) {
    lines.push(
      `Use the ${input.referenceCount} attached reference image(s) as visual inspiration for motif, palette, or appearance, adapted into a clean borderless square RPG skill icon.`
    );
  }

  return lines.join('\n\n');
}

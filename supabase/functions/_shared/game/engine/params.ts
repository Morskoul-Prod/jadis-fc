// Paramètres du moteur de match, réglés par simulation (docs/conception.md §12, scripts/simulate.ts).
export const ENGINE = {
  minutes: 90,
  /** Remplacements autorisés par équipe et par match. */
  maxSubstitutions: 5,
  /** Probabilité qu'un titulaire de champ se blesse pendant le match (par équipe). */
  injuryChance: 0.12,
  /** Joueur blessé resté sur le terrain faute de changement : sa forme est écrasée. */
  injuredForm: -0.6,
  /** Occasions par minute et par équipe à force égale (≈ 12 tirs par match). */
  chanceRate: 0.135,
  /** Poids du milieu dans le partage du ballon : part = m^k / (m^k + m'^k). */
  possessionExponent: 1.5,
  /** Effet de la qualité attaque/défense sur le nombre d'occasions et sur la conversion. */
  chanceQualityExponent: 0.5,
  goalQualityExponent: 0.8,
  /** Probabilité de but d'une occasion à force égale, face à un gardien « 3 étoiles ». */
  baseGoalChance: 0.11,
  goalKeeperExponent: 0.6,
  goalChanceBounds: [0.02, 0.3] as const,
  /** Avantage d'un style sur celui qu'il bat : occasions ×(1+x) pour lui, ×(1−x) pour l'autre. */
  styleEdge: 0.14,
  /** Lignes : force ∝ (nombre de joueurs / référence)^γ, pour que les formations aient des profils distincts. */
  formationExponent: 0.2,
  lineReference: { defence: 4, midfield: 4, attack: 2 },
  /** Réglage fin par formation (multiplicateur de chaque ligne), ajusté par simulation. */
  formationTuning: {
    '4-3-3': { defence: 1, midfield: 1, attack: 1 },
    '4-4-2': { defence: 1, midfield: 1, attack: 1 },
    '3-5-2': { defence: 1, midfield: 1, attack: 1 },
    '5-3-2': { defence: 1, midfield: 1, attack: 1 },
    '4-5-1': { defence: 1.04, midfield: 1.02, attack: 1.06 },
  },
  /** Avantage du terrain. */
  homeAdvantage: 0.02,
  /** Entraînement : niveau 100 = +x sur la ligne. */
  trainingMax: 0.1,
  /** Fatigue après la 60e minute : perte maximale à la 90e, réduite jusqu'à 80 % par la condition physique. */
  fatigue: 0.08,
  fatigueStart: 60,
  fitnessRelief: 0.8,
  pressingFatigueMultiplier: 1.15,
  /** Répartition des occasions non converties. */
  saveShare: 0.6,
  woodworkShare: 0.1,
  /**
   * Actions hors tirs (tacles, interceptions, dégagements, tirs contrés, passes clés) : elles ne changent pas le score,
   * elles servent aux notes. Tirées sur un générateur à part, pour ne pas toucher au déroulé du match.
   */
  actions: {
    /** Actions défensives par minute et par équipe à possession égale (≈ 18 par match). */
    defensiveRate: 0.2,
    /** Part des tirs ratés contrés par un défenseur. */
    blockChance: 0.4,
    /** Part des tirs non convertis précédés d'une passe clé. */
    keyPassChance: 0.5,
    /** Qui agit, selon la ligne (× niveau du joueur). */
    defenceWeights: { goal: 0, defence: 3, midfield: 2, attack: 0.4 },
    creatorWeights: { goal: 0, defence: 0.3, midfield: 3, attack: 1.5 },
  },
  /** Traits (effets légers). */
  traits: { buteur: 1.08, mur: 1.02, capitaine: 1.005 },
} as const

/** Generic terminals of the complex (never real names: CLAUDE.md rule 6). Share of the volume as in the prototype. */
export type TerminalSeed = { id: string; name: string; port_locode: string; share: number };

export const TERMINALS: TerminalSeed[] = [
  { id: 'NORTE', name: 'Terminal Norte', port_locode: 'BRNVT', share: 0.55 },
  { id: 'SUL', name: 'Terminal Sul', port_locode: 'BRITJ', share: 0.45 },
];

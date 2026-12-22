import { Hole, holeNumberOf, isScored, HoleScores } from './scoring';

// The tee a tournament is playing on a course (the first one unless its creator chose another)
export const teeOf = (tournament: any, course: any): any => {
  const index = tournament?.courseSettings?.[course?.id]?.selectedTeeIndex || 0;
  return course?.tees?.[index] || course?.tees?.[0] || null;
};

// Course pages give yardages per tee colour on each hole, or a list of holes on each tee
export const yardsOf = (hole: Hole, index: number, tee: any): number | null => {
  const teeHole = tee?.holes?.[index];
  return teeHole?.yards || teeHole?.yardage || hole.yardages?.[(tee?.name || '').toLowerCase()] || hole.yards || hole.yardage || null;
};

// Numbers of the holes without a score
export const missingHoles = (holes: Hole[], scores: HoleScores | undefined): number[] =>
  holes.map(holeNumberOf).filter(number => !isScored(scores?.[number]));

// First names for narrow columns, with an initial where two are the same: "Tim H", "Tim R"
export const shortNames = (names: string[]): string[] => {
  const words = names.map(name => name.trim().split(/\s+/));
  return words.map(([first, ...rest]) =>
    rest.length > 0 && words.filter(other => other[0] === first).length > 1 ? `${first} ${rest[rest.length - 1][0]}` : first);
};

export const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

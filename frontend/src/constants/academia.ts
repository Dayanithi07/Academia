export const MAX_SCHOOLS_CAP = 5;
export const MAX_USERS_CAP = 1000;

export const SYLLABUS_HIERARCHY: Record<
  string,
  Record<number, Record<string, Record<string, string[]>>>
> = {
  CBSE: {
    10: {
      Mathematics: {
        'Real Numbers': ['Euclid Division Lemma', 'Fundamental Theorem of Arithmetic'],
        Polynomials: ['Zeroes of Polynomial', 'Division Algorithm'],
        'Quadratic Equations': ['Factorisation', 'Quadratic Formula'],
      },
      Science: {
        'Chemical Reactions': ['Balancing Equations', 'Types of Reactions'],
        'Life Processes': ['Nutrition', 'Respiration', 'Circulation'],
      },
    },
    12: {
      Physics: {
        Electrostatics: ['Coulomb Law', 'Gauss Law'],
        Optics: ['Ray Optics', 'Wave Optics'],
      },
      Chemistry: {
        Solutions: ['Raoult Law', 'Colligative Properties'],
        Electrochemistry: ['Nernst Equation', 'Conductance'],
      },
    },
  },
};

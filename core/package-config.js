/**
 * Central, immutable package and resource definitions for CN QuickShare.
 *
 * Total unique resources: 15
 * - 6 shared between FSD MERN and FSD SpringBOOT
 * - 2 FSD MERN specific
 * - 2 FSD SpringBOOT specific
 * - 5 Data Analytics (DA) specific (including its own separate DA Terms and Conditions)
 */

export const PACKAGE_IDS = Object.freeze({
  FSD_MERN: 'fsd_mern',
  FSD_SPRINGBOOT: 'fsd_springboot',
  DATA_ANALYTICS: 'data_analytics',
  DATA_SCIENCE: 'data_science',
  GEN_AI: 'gen_ai',
  GENAI_JB: 'genai_jb',
});

export const RESOURCE_CATEGORIES = Object.freeze({
  SHARED_FSD: 'Shared FSD',
  FSD_MERN: 'FSD MERN',
  FSD_SPRINGBOOT: 'FSD SpringBOOT',
  DATA_ANALYTICS: 'Data Analytics',
  DATA_SCIENCE: 'Data Science',
  GEN_AI: 'Gen AI',
  GENAI_JB: 'GenAI Job Bootcamp',
  UNASSIGNED: 'Unassigned',
});

export const RESOURCE_DEFINITIONS = Object.freeze({
  MERN_BROCHURE: Object.freeze({
    id: 'MERN_BROCHURE',
    label: 'FSD MERN BROCHURE',
    category: RESOURCE_CATEGORIES.FSD_MERN,
    shared: false,
    packages: Object.freeze([PACKAGE_IDS.FSD_MERN]),
    matchNames: Object.freeze([
      'fsd mern brochure',
      'mern brochure',
    ]),
  }),
  MERN_CURRICULUM: Object.freeze({
    id: 'MERN_CURRICULUM',
    label: 'MERN CURRICULUM',
    category: RESOURCE_CATEGORIES.FSD_MERN,
    shared: false,
    packages: Object.freeze([PACKAGE_IDS.FSD_MERN]),
    matchNames: Object.freeze([
      'mern curriculum',
      'fsd mern curriculum',
      'mern detailed curriculum',
    ]),
  }),
  SB_BROCHURE: Object.freeze({
    id: 'SB_BROCHURE',
    label: 'SpringBOOT Brochure',
    category: RESOURCE_CATEGORIES.FSD_SPRINGBOOT,
    shared: false,
    packages: Object.freeze([PACKAGE_IDS.FSD_SPRINGBOOT]),
    matchNames: Object.freeze([
      'springboot brochure',
      'spring boot brochure',
      'fsd springboot brochure',
      'java springboot brochure',
    ]),
  }),
  SB_CURRICULUM: Object.freeze({
    id: 'SB_CURRICULUM',
    label: 'Java SpringBOOT Detailed Curriculum',
    category: RESOURCE_CATEGORIES.FSD_SPRINGBOOT,
    shared: false,
    packages: Object.freeze([PACKAGE_IDS.FSD_SPRINGBOOT]),
    matchNames: Object.freeze([
      'java springboot detailed curriculum',
      'java spring boot detailed curriculum',
      'springboot detailed curriculum',
      'springboot curriculum',
    ]),
  }),
  SHARED_OS_SD_DBMS_APTI: Object.freeze({
    id: 'SHARED_OS_SD_DBMS_APTI',
    label: 'Detailed curriculum OS, SD, DBMS, Aptitude',
    category: RESOURCE_CATEGORIES.SHARED_FSD,
    shared: true,
    packages: Object.freeze([PACKAGE_IDS.FSD_MERN, PACKAGE_IDS.FSD_SPRINGBOOT]),
    matchNames: Object.freeze([
      'detailed curriculum os, sd, dbms, aptitude',
      'detailed curriculum os sd dbms aptitude',
      'os, sd, dbms, aptitude',
      'os sd dbms aptitude',
    ]),
  }),
  SHARED_ELECTIVES: Object.freeze({
    id: 'SHARED_ELECTIVES',
    label: 'FSD ELECTIVES',
    category: RESOURCE_CATEGORIES.SHARED_FSD,
    shared: true,
    packages: Object.freeze([PACKAGE_IDS.FSD_MERN, PACKAGE_IDS.FSD_SPRINGBOOT]),
    matchNames: Object.freeze([
      'fsd electives',
      'electives',
    ]),
  }),
  SHARED_FSD_TERMS: Object.freeze({
    id: 'SHARED_FSD_TERMS',
    label: 'Terms and Conditions',
    category: RESOURCE_CATEGORIES.SHARED_FSD,
    shared: true,
    packages: Object.freeze([PACKAGE_IDS.FSD_MERN, PACKAGE_IDS.FSD_SPRINGBOOT]),
    matchNames: Object.freeze([
      'terms and conditions',
      'fsd terms and conditions',
      'terms & conditions',
      'fsd terms & conditions',
    ]),
  }),
  SHARED_PLACEMENT: Object.freeze({
    id: 'SHARED_PLACEMENT',
    label: 'FSD Placement Brochure',
    category: RESOURCE_CATEGORIES.SHARED_FSD,
    shared: true,
    packages: Object.freeze([PACKAGE_IDS.FSD_MERN, PACKAGE_IDS.FSD_SPRINGBOOT]),
    matchNames: Object.freeze([
      'fsd placement brochure',
      'placement brochure fsd',
      'placement brochure',
    ]),
  }),
  SHARED_CAREER_PLAN: Object.freeze({
    id: 'SHARED_CAREER_PLAN',
    label: 'Career Plan FSD',
    category: RESOURCE_CATEGORIES.SHARED_FSD,
    shared: true,
    packages: Object.freeze([PACKAGE_IDS.FSD_MERN, PACKAGE_IDS.FSD_SPRINGBOOT]),
    matchNames: Object.freeze([
      'career plan fsd',
      'fsd career plan',
    ]),
  }),
  SHARED_JBSD_FEES: Object.freeze({
    id: 'SHARED_JBSD_FEES',
    label: 'JBSD Fees',
    category: RESOURCE_CATEGORIES.SHARED_FSD,
    shared: true,
    packages: Object.freeze([PACKAGE_IDS.FSD_MERN, PACKAGE_IDS.FSD_SPRINGBOOT]),
    matchNames: Object.freeze([
      'jbsd fees',
      'jbsd fee',
      'jbsd fee structure',
    ]),
  }),
  DA_BROCHURE: Object.freeze({
    id: 'DA_BROCHURE',
    label: 'DA Brochure',
    category: RESOURCE_CATEGORIES.DATA_ANALYTICS,
    shared: false,
    packages: Object.freeze([PACKAGE_IDS.DATA_ANALYTICS]),
    matchNames: Object.freeze([
      'da brochure',
      'data analytics brochure',
    ]),
  }),
  DA_CURRICULUM: Object.freeze({
    id: 'DA_CURRICULUM',
    label: 'Detailed Curriculum DA with Gen AI',
    category: RESOURCE_CATEGORIES.DATA_ANALYTICS,
    shared: false,
    packages: Object.freeze([PACKAGE_IDS.DATA_ANALYTICS]),
    matchNames: Object.freeze([
      'detailed curriculum da with gen ai',
      'detailed curriculum da with genai',
      'da detailed curriculum',
      'da curriculum',
      'data analytics curriculum',
    ]),
  }),
  DA_TERMS: Object.freeze({
    id: 'DA_TERMS',
    label: 'DA Terms and Conditions',
    category: RESOURCE_CATEGORIES.DATA_ANALYTICS,
    shared: false,
    packages: Object.freeze([PACKAGE_IDS.DATA_ANALYTICS]),
    matchNames: Object.freeze([
      'da terms and conditions',
      'da terms & conditions',
      'data analytics terms and conditions',
      'data analytics terms & conditions',
    ]),
  }),
  DA_CAREER_PLAN: Object.freeze({
    id: 'DA_CAREER_PLAN',
    label: 'Career Plan Data Analytics',
    category: RESOURCE_CATEGORIES.DATA_ANALYTICS,
    shared: false,
    packages: Object.freeze([PACKAGE_IDS.DATA_ANALYTICS]),
    matchNames: Object.freeze([
      'career plan data analytics',
      'career plan da',
      'data analytics career plan',
    ]),
  }),
  DA_JBDA_FEES: Object.freeze({
    id: 'DA_JBDA_FEES',
    label: 'JBDA Fees',
    category: RESOURCE_CATEGORIES.DATA_ANALYTICS,
    shared: false,
    packages: Object.freeze([PACKAGE_IDS.DATA_ANALYTICS]),
    matchNames: Object.freeze([
      'jbda fees',
      'jbda fee',
      'jbda fee structure',
    ]),
  }),
  GENAI_BROCHURE: Object.freeze({
    id: 'GENAI_BROCHURE',
    label: 'Gen AI brochure',
    category: RESOURCE_CATEGORIES.GEN_AI,
    shared: false,
    packages: Object.freeze([PACKAGE_IDS.GEN_AI]),
    matchNames: Object.freeze([
      'gen ai brochure',
      'genai brochure',
      'generative ai brochure',
    ]),
  }),
  GENAI_FEES: Object.freeze({
    id: 'GENAI_FEES',
    label: 'GenAI Fees',
    category: RESOURCE_CATEGORIES.GEN_AI,
    shared: false,
    packages: Object.freeze([PACKAGE_IDS.GEN_AI]),
    matchNames: Object.freeze([
      'genai fees',
      'gen ai fees',
      'genai fee',
      'gen ai fee',
      'genai fee structure',
    ]),
  }),
  GENAI_JB_BROCHURE: Object.freeze({
    id: 'GENAI_JB_BROCHURE',
    label: 'GenAI JB Brochure',
    category: RESOURCE_CATEGORIES.GENAI_JB,
    shared: false,
    packages: Object.freeze([PACKAGE_IDS.GENAI_JB]),
    matchNames: Object.freeze([
      'genai jb brochure',
      'gen ai jb brochure',
      'genai job bootcamp brochure',
      'gen ai job bootcamp brochure',
    ]),
  }),
  GENAI_JB_TERMS: Object.freeze({
    id: 'GENAI_JB_TERMS',
    label: 'Terms and conditions GENAi JB',
    category: RESOURCE_CATEGORIES.GENAI_JB,
    shared: false,
    packages: Object.freeze([PACKAGE_IDS.GENAI_JB]),
    matchNames: Object.freeze([
      'terms and conditions genai jb',
      'terms and conditons genai jb',
      'terms & conditions genai jb',
      'genai jb terms and conditions',
      'genai jb terms',
    ]),
  }),
  GENAI_JB_FEES: Object.freeze({
    id: 'GENAI_JB_FEES',
    label: 'GenAI JB Fees',
    category: RESOURCE_CATEGORIES.GENAI_JB,
    shared: false,
    packages: Object.freeze([PACKAGE_IDS.GENAI_JB]),
    matchNames: Object.freeze([
      'genai jb fees',
      'gen ai jb fees',
      'genai jb fee',
      'genai job bootcamp fees',
    ]),
  }),
  DSC_BROCHURE: Object.freeze({
    id: 'DSC_BROCHURE',
    label: 'DSC Brochure',
    category: RESOURCE_CATEGORIES.DATA_SCIENCE,
    shared: false,
    packages: Object.freeze([PACKAGE_IDS.DATA_SCIENCE]),
    matchNames: Object.freeze([
      'dsc brochure',
      'data science brochure',
      'cn dsc brochure',
    ]),
  }),
  DSC_CAREER_OUTCOMES: Object.freeze({
    id: 'DSC_CAREER_OUTCOMES',
    label: 'career outcomes and guide',
    category: RESOURCE_CATEGORIES.DATA_SCIENCE,
    shared: false,
    packages: Object.freeze([PACKAGE_IDS.DATA_SCIENCE]),
    matchNames: Object.freeze([
      'career outcomes and guide',
      'dsc career outcomes and guide',
      'career outcomes & guide',
      'career outcomes guide',
    ]),
  }),
  DSC_PLACEMENT: Object.freeze({
    id: 'DSC_PLACEMENT',
    label: 'CN DSC placement',
    category: RESOURCE_CATEGORIES.DATA_SCIENCE,
    shared: false,
    packages: Object.freeze([PACKAGE_IDS.DATA_SCIENCE]),
    matchNames: Object.freeze([
      'cn dsc placement',
      'dsc placement',
      'dsc placement brochure',
      'cn dsc placement brochure',
    ]),
  }),
  DSC_TERMS: Object.freeze({
    id: 'DSC_TERMS',
    label: 'terms and conditions DSC',
    category: RESOURCE_CATEGORIES.DATA_SCIENCE,
    shared: false,
    packages: Object.freeze([PACKAGE_IDS.DATA_SCIENCE]),
    matchNames: Object.freeze([
      'terms and conditions dsc',
      'dsc terms and conditions',
      'terms & conditions dsc',
      'dsc terms & conditions',
    ]),
  }),
  DSC_FEES: Object.freeze({
    id: 'DSC_FEES',
    label: 'DSC Fees',
    category: RESOURCE_CATEGORIES.DATA_SCIENCE,
    shared: false,
    packages: Object.freeze([PACKAGE_IDS.DATA_SCIENCE]),
    matchNames: Object.freeze([
      'dsc fees',
      'dsc fee',
      'dsc fee structure',
    ]),
  }),
});

export const PACKAGE_MANIFESTS = Object.freeze({
  [PACKAGE_IDS.FSD_MERN]: Object.freeze({
    id: PACKAGE_IDS.FSD_MERN,
    name: 'FSD MERN',
    buttonLabel: 'FSD MERN',
    fullTitle: 'Send FSD MERN Details',
    resourceIds: Object.freeze([
      'MERN_BROCHURE',
      'MERN_CURRICULUM',
      'SHARED_OS_SD_DBMS_APTI',
      'SHARED_ELECTIVES',
      'SHARED_FSD_TERMS',
      'SHARED_PLACEMENT',
      'SHARED_CAREER_PLAN',
      'SHARED_JBSD_FEES',
    ]),
  }),
  [PACKAGE_IDS.FSD_SPRINGBOOT]: Object.freeze({
    id: PACKAGE_IDS.FSD_SPRINGBOOT,
    name: 'FSD SpringBOOT',
    buttonLabel: 'FSD SpringBOOT',
    fullTitle: 'Send FSD SpringBOOT Details',
    resourceIds: Object.freeze([
      'SB_BROCHURE',
      'SB_CURRICULUM',
      'SHARED_ELECTIVES',
      'SHARED_OS_SD_DBMS_APTI',
      'SHARED_FSD_TERMS',
      'SHARED_PLACEMENT',
      'SHARED_CAREER_PLAN',
      'SHARED_JBSD_FEES',
    ]),
  }),
  [PACKAGE_IDS.DATA_ANALYTICS]: Object.freeze({
    id: PACKAGE_IDS.DATA_ANALYTICS,
    name: 'Data Analytics',
    buttonLabel: 'Data Analytics',
    fullTitle: 'Send Data Analytics (DA) Details',
    resourceIds: Object.freeze([
      'DA_BROCHURE',
      'DA_CURRICULUM',
      'DA_TERMS',
      'DA_CAREER_PLAN',
      'DA_JBDA_FEES',
    ]),
  }),
  [PACKAGE_IDS.DATA_SCIENCE]: Object.freeze({
    id: PACKAGE_IDS.DATA_SCIENCE,
    name: 'Data Science',
    buttonLabel: 'Data Science',
    fullTitle: 'Send Data Science (DSC) Details',
    resourceIds: Object.freeze([
      'DSC_BROCHURE',
      'DSC_CAREER_OUTCOMES',
      'DSC_PLACEMENT',
      'DSC_TERMS',
      'DSC_FEES',
    ]),
  }),
  [PACKAGE_IDS.GEN_AI]: Object.freeze({
    id: PACKAGE_IDS.GEN_AI,
    name: 'Gen AI',
    buttonLabel: 'Gen AI',
    fullTitle: 'Send Gen AI Details',
    resourceIds: Object.freeze([
      'GENAI_BROCHURE',
      'GENAI_FEES',
    ]),
  }),
  [PACKAGE_IDS.GENAI_JB]: Object.freeze({
    id: PACKAGE_IDS.GENAI_JB,
    name: 'GenAI Job Bootcamp',
    buttonLabel: 'GenAI JB',
    fullTitle: 'Send GenAI Job Bootcamp Details',
    resourceIds: Object.freeze([
      'GENAI_JB_BROCHURE',
      'GENAI_JB_TERMS',
      'GENAI_JB_FEES',
    ]),
  }),
});

export const ORDERED_PACKAGE_IDS = Object.freeze([
  PACKAGE_IDS.FSD_MERN,
  PACKAGE_IDS.FSD_SPRINGBOOT,
  PACKAGE_IDS.DATA_ANALYTICS,
  PACKAGE_IDS.DATA_SCIENCE,
  PACKAGE_IDS.GEN_AI,
  PACKAGE_IDS.GENAI_JB,
]);

export const ALL_RESOURCE_IDS = Object.freeze(Object.keys(RESOURCE_DEFINITIONS));

/**
 * Normalize a PDF filename for deterministic matching.
 * Strips .pdf extension, replaces underscores with spaces, collapses whitespace, lowercases.
 */
export function normalizeFilename(filename) {
  if (typeof filename !== 'string') return '';
  return filename
    .trim()
    .replace(/\.pdf$/i, '')
    .replace(/_/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

/**
 * Match a filename against RESOURCE_DEFINITIONS.
 * Returns { status: 'matched' | 'ambiguous' | 'unrecognized', resourceIds: string[] }.
 */
export function matchFilenameToResource(filename) {
  const norm = normalizeFilename(filename);
  if (!norm) {
    return { status: 'unrecognized', resourceIds: [] };
  }

  const matchedIds = [];
  for (const def of Object.values(RESOURCE_DEFINITIONS)) {
    const candidates = [
      normalizeFilename(def.label),
      ...def.matchNames.map((n) => normalizeFilename(n)),
    ];
    if (candidates.includes(norm)) {
      matchedIds.push(def.id);
    }
  }

  if (matchedIds.length === 1) {
    return { status: 'matched', resourceIds: matchedIds };
  }
  if (matchedIds.length > 1) {
    return { status: 'ambiguous', resourceIds: matchedIds };
  }
  return { status: 'unrecognized', resourceIds: [] };
}

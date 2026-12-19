import type { Dictionary } from "../translator";
import { PART1 } from "./part1";
import { PART2 } from "./part2";
import { PART3 } from "./part3";
import { PART4 } from "./part4";
import { PART5 } from "./part5";
import { PART6 } from "./part6";
import { PART7 } from "./part7";

/** Bangla source text -> English. Coverage is enforced by tests/i18n.test.ts. */
export const EN: Dictionary = { ...PART1, ...PART2, ...PART3, ...PART4, ...PART5, ...PART6, ...PART7 };

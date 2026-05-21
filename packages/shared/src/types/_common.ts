export type TimestampLike = Date | { seconds: number; nanoseconds: number };

export type Mood =
  | "cozy"
  | "dramatic"
  | "whispered"
  | "bedtime"
  | "playful"
  | "ominous"
  | "warm"
  | "calm"
  | "neutral";

export type AgeRange = "3-5" | "5-7" | "7-9" | "9-12" | "12+" | "all";

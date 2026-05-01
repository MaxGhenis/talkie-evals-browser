export type GsmRecord = {
  doc_id: number;
  run: "zero-shot" | "5-shot";
  question: string;
  gold_text: string;
  gold: string | null;
  response: string;
  strict_pred?: string;
  strict_correct?: boolean;
  flex_pred?: string;
  flex_correct?: boolean;
};

export type ArithRecord = {
  model: "talkie-1930-13b-base" | "talkie-1930-13b-it" | "talkie-web-13b-base";
  task: string;
  task_desc: string;
  index: number;
  context: string;
  gold: string;
  top: string;
  correct: boolean;
  first_correct: boolean;
};

export type EvalsData = {
  meta: {
    description: string;
    gsm8k_zero_shot_n: number;
    gsm8k_5shot_n: number;
    arithmetic_rows: number;
  };
  gsm8k: {
    "zero-shot": GsmRecord[];
    "5-shot": GsmRecord[];
  };
  arithmetic: ArithRecord[];
};

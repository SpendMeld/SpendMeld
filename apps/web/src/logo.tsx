import { indigo, mint, ribbon } from "./brand";

export function Mark() {
  return (
    <svg viewBox="0 0 1000 1000" aria-hidden="true">
      <rect width="1000" height="1000" rx="255" fill={indigo} />
      <path d={ribbon} fill="white" />
      <path d={ribbon} transform="rotate(180 500 500)" fill={mint} />
    </svg>
  );
}

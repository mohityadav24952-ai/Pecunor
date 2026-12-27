/** Compares reasons with the strongest one beside them. It is not a percentage of the risk. */
export function Weight({ value, most }: { value: number; most: number }) {
  return <span className="weight" aria-hidden="true"><span style={{ width: `${Math.max((value / most) * 100, 2)}%` }} /></span>;
}

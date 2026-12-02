const LABEL = { W: 'V', D: 'N', L: 'P' } as const;

export function FormChips({ form }: { form: ('W' | 'D' | 'L')[] }) {
  return (
    <span className="form">
      {form.map((r, i) => (
        <span key={i} className={`chip chip-${r}`}>
          {LABEL[r]}
        </span>
      ))}
    </span>
  );
}

const DIGITS = ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9'];

/**
 * A number drawn as slot-machine reels: every digit is a column of 0–9 that rolls on the
 * y axis to its new value. Reels are keyed from the right, so a digit keeps its reel (and
 * rolls) when the number changes; separators stay still.
 */
export function SlotNumber({ value, className }: { value: number; className?: string }) {
  const chars = value.toLocaleString('en-US').split('');
  return (
    <span className={`dv65-slot${className ? ` ${className}` : ''}`}>
      {chars.map((char, index) => {
        const fromRight = chars.length - index;
        const digit = DIGITS.indexOf(char);
        if (digit < 0)
          return (
            <span className="dv65-slot__sep" key={`s${fromRight}`}>
              {char}
            </span>
          );
        return (
          <span className="dv65-slot__cell" key={`d${fromRight}`}>
            <span
              className="dv65-slot__reel"
              style={{
                transform: `translateY(${-digit * 10}%)`,
                transitionDelay: `${(fromRight - 1) * 45}ms`,
              }}
            >
              {DIGITS.map((d) => (
                <span key={d}>{d}</span>
              ))}
            </span>
          </span>
        );
      })}
    </span>
  );
}

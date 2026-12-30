import { Fragment, type CSSProperties } from 'react';
import type { Line } from '@/lib/types';

/** The words of one line. The coloured sweep is CSS (.sung), driven by useScene. */
export function SungWords({ line }: { line: Line }) {
  return line.words.map((w, i) => (
    <Fragment key={i}>
      {i > 0 && ' '}
      <span className="sung" data-t={w.t}>
        {w.t}
      </span>
    </Fragment>
  ));
}

export const speakerStyle = (color: string) => ({ '--speaker': color }) as CSSProperties;

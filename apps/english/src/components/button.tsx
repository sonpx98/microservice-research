import type { ComponentProps } from 'react';

const LOOKS = {
  solid: 'bg-primary text-primary-foreground hover:bg-primary/90',
  soft: 'bg-secondary text-secondary-foreground hover:bg-secondary/80',
  bare: 'text-muted-foreground hover:bg-accent hover:text-foreground',
};

export type Look = keyof typeof LOOKS;

const SIZES = { md: 'h-11 px-5', sm: 'h-9 px-4', icon: 'size-11', iconSm: 'size-9' };

export const buttonClass = (look: Look = 'soft', size: keyof typeof SIZES = 'md', extra = '') =>
  `inline-flex shrink-0 items-center justify-center gap-2 rounded-full text-sm font-semibold transition-colors disabled:opacity-45 [&_svg]:size-5 ${SIZES[size]} ${LOOKS[look]} ${extra}`;

type Props = ComponentProps<'button'> & { look?: Look; small?: boolean };

export function Button({ look, small, className, ...props }: Props) {
  return <button type="button" className={buttonClass(look, small ? 'sm' : 'md', className)} {...props} />;
}

export function IconButton({ look = 'bare', small, className, label, ...props }: Props & { label: string }) {
  return <button type="button" aria-label={label} title={label} className={buttonClass(look, small ? 'iconSm' : 'icon', className)} {...props} />;
}

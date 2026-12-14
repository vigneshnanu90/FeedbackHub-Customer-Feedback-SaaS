import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { NpsInput } from '../components/public/NpsInput';
import { renderWithMantine } from './utils';

function Controlled({ onChange }: { onChange: (value: number) => void }) {
  const [value, setValue] = useState<number | null>(null);
  return (
    <NpsInput
      value={value}
      onChange={(next) => {
        setValue(next);
        onChange(next);
      }}
    />
  );
}

describe('NpsInput', () => {
  it('renders an 11-option radio group with one tab stop', () => {
    renderWithMantine(<NpsInput value={null} onChange={vi.fn()} />);
    expect(screen.getByRole('radiogroup')).toBeInTheDocument();
    const radios = screen.getAllByRole('radio');
    expect(radios).toHaveLength(11);
    expect(radios.filter((r) => r.tabIndex === 0)).toHaveLength(1);
    expect(radios[0]).toHaveAttribute('tabindex', '0');
  });

  it('selects a score on click', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    renderWithMantine(<Controlled onChange={onChange} />);
    await user.click(screen.getByRole('radio', { name: '7 out of 10' }));
    expect(onChange).toHaveBeenLastCalledWith(7);
    expect(screen.getByRole('radio', { name: '7 out of 10' })).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByRole('radio', { name: '7 out of 10' })).toHaveAttribute('tabindex', '0');
  });

  it('supports arrow, Home and End keys, clamped to 0..10', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    renderWithMantine(<Controlled onChange={onChange} />);

    await user.click(screen.getByRole('radio', { name: '9 out of 10' }));
    await user.keyboard('{ArrowRight}');
    expect(onChange).toHaveBeenLastCalledWith(10);
    expect(screen.getByRole('radio', { name: '10 out of 10' })).toHaveFocus();

    await user.keyboard('{ArrowRight}');
    expect(onChange).toHaveBeenLastCalledWith(10);

    await user.keyboard('{ArrowLeft}{ArrowDown}');
    expect(onChange).toHaveBeenLastCalledWith(8);

    await user.keyboard('{ArrowUp}');
    expect(onChange).toHaveBeenLastCalledWith(9);

    await user.keyboard('{Home}');
    expect(onChange).toHaveBeenLastCalledWith(0);
    expect(screen.getByRole('radio', { name: '0 out of 10' })).toHaveFocus();

    await user.keyboard('{ArrowLeft}');
    expect(onChange).toHaveBeenLastCalledWith(0);

    await user.keyboard('{End}');
    expect(onChange).toHaveBeenLastCalledWith(10);
    expect(screen.getByRole('radio', { name: '10 out of 10' })).toHaveAttribute('aria-checked', 'true');
  });

  it('marks the group invalid', () => {
    renderWithMantine(<NpsInput value={3} onChange={vi.fn()} invalid labelledBy="lbl" />);
    const group = screen.getByRole('radiogroup');
    expect(group).toHaveAttribute('aria-invalid', 'true');
    expect(group).toHaveAttribute('aria-labelledby', 'lbl');
  });
});

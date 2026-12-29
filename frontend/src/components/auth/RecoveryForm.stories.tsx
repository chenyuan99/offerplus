import type { Meta, StoryObj } from '@storybook/react-vite';
import { RecoveryForm } from './RecoveryForm';

export default {
  title: 'Auth/Password recovery',
  component: RecoveryForm,
  args: {
    busy: false, error: '', onSubmit: event => event.preventDefault(), onCancel: () => {},
  },
} satisfies Meta<typeof RecoveryForm>;

type Story = StoryObj<typeof RecoveryForm>;
export const Empty: Story = {};
export const KeyboardFocus: Story = {
  play: ({ canvasElement }) => canvasElement.querySelector('input')?.focus(),
};
export const Updating: Story = { args: { busy: true } };
export const Mismatch: Story = { args: { error: 'Enter the same new password in both fields.' } };

import type { Meta, StoryObj } from '@storybook/react-vite';
import { AppleButton } from './AppleSignIn';

export default {
  title: 'Auth/Apple',
  component: AppleButton,
  args: { status: 'idle', onClick: () => {} },
} satisfies Meta<typeof AppleButton>;

type Story = StoryObj<typeof AppleButton>;
export const Ready: Story = {};
export const Opening: Story = { args: { status: 'pending' } };
export const OtherMethodPending: Story = { args: { disabled: true } };
export const RestoredFocus: Story = { args: { status: 'cancelled' } };
export const SignInFailed: Story = { args: { status: 'failed' } };
export const Unavailable: Story = { render: () => <></> };

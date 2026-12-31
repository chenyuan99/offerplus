import { useState, type ComponentProps } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent } from 'storybook/test';
import { MemoryRouter } from 'react-router-dom';
import { NavbarView } from './Navbar';

function Preview(props: ComponentProps<typeof NavbarView>) {
  const [open, setOpen] = useState(props.isMenuOpen);
  const [account, setAccount] = useState(props.account);
  return (
    <MemoryRouter initialEntries={[account ? '/dashboard' : '/interview']}>
      <div className="min-h-screen bg-gray-100">
        <NavbarView
          account={account}
          isMenuOpen={open}
          setIsMenuOpen={setOpen}
          signOut={() => { setAccount(null); props.signOut(); }}
        />
      </div>
    </MemoryRouter>
  );
}

const meta = {
  title: 'Components/Navbar',
  component: NavbarView,
  args: {
    account: { email: 'alex@example.test' },
    isMenuOpen: false,
    setIsMenuOpen: fn(),
    signOut: fn(),
  },
  render: args => <Preview {...args} />,
  parameters: { layout: 'fullscreen' },
  tags: ['autodocs'],
} satisfies Meta<typeof NavbarView>;

export default meta;
type Story = StoryObj<typeof meta>;

export const SignedIn: Story = {};
export const SignedOut: Story = { args: { account: null } };

export const AccountFocus: Story = {
  args: { account: { email: 'avery.long.synthetic.address.for.layout.checks@example.test' } },
  play: async ({ canvas }) => {
    if (!globalThis.matchMedia('(min-width: 64rem)').matches) return;
    const button = canvas.getByRole('button', { name: 'Account menu' });
    button.focus();
    await userEvent.keyboard('{Enter}{Tab}');
    await expect(canvas.getByRole('link', { name: 'Profile' })).toHaveFocus();
  },
};

export const MobileMenu: Story = {
  globals: { viewport: { value: 'mobile2' } },
  args: { isMenuOpen: true },
};

import type { Meta, StoryObj } from '@storybook/react-vite';
import { LocalConnections } from './LocalConnections';

const meta = {
  title: 'Connections/Local MCP',
  component: LocalConnections,
  args: {
    account: { id: 'owner', email: 'test@example.invalid' },
    setup: true,
    call: async (): Promise<unknown> => [],
  },
} satisfies Meta<typeof LocalConnections>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Empty: Story = {};
export const Keyboard: Story = {
  play: async ({ canvas }) => {
    canvas.getByRole('textbox').focus();
  },
};
export const Loading: Story = { args: { call: () => new Promise(() => {}) } };
export const Failure: Story = {
  args: {
    call: async () => {
      throw Error();
    },
  },
};
export const Review: Story = {
  args: {
    call: async () => [
      {
        id: 'sample',
        expires_at: '2027-01-02T00:00:00Z',
        activated: true,
        scopes: ['applications'],
        requests: [
          {
            id: 'request',
            operation: 'update_application',
            expires_at: '2027-01-01T00:00:00Z',
            target: { title: 'Test role', company: 'Synthetic' },
            payload: { application_id: 1, updates: { status: 'oa' } },
          },
        ],
      },
    ],
  },
};

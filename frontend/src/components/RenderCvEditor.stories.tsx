import type { Meta, StoryObj } from '@storybook/react-vite';
import { userEvent, within } from 'storybook/test';
import { RenderCvEditor } from './RenderCvEditor';
import { RenderCvExport } from './RenderCvExport';

const source = 'cv:\n  name: Alex Example\n  sections:\n    skills:\n      - Testing';
const meta = {
  title: 'ResumeGPT/RenderCV',
  component: RenderCvEditor,
  args: { owner: 'story', text: '', change: () => undefined },
} satisfies Meta<typeof RenderCvEditor>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Empty: Story = {};
export const Focused: Story = {
  args: { source, text: 'Alex Example' },
  play: async ({ canvasElement }) => {
    await userEvent.click(within(canvasElement).getByDisplayValue('Alex Example'));
  },
};
export const Invalid: Story = { args: { source: 'cv: [broken' } };
export const Reading: Story = {
  play: async ({ canvasElement }) => {
    const file = new File([source], 'example.yml', { type: 'application/yaml' });
    file.arrayBuffer = () => new Promise(() => undefined);
    await userEvent.upload(within(canvasElement).getByLabelText('Import RenderCV YAML'), file);
  },
};
export const Saved: Story = {
  render: () => <RenderCvExport owner="story" source={source} />,
};

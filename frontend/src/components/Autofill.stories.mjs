import { createElement } from 'react'
import { userEvent, within } from 'storybook/test'
import { AutofillView } from '../../../extension/src/Autofill'
import popup from '../../../extension/entrypoints/popup/style.css?inline'
import panel from '../../../extension/entrypoints/sidepanel/style.css?inline'

const idle = () => undefined
const review = {
  token: 'example',
  rows: [
    { id: 'name', label: 'First name', value: 'Mira', origin: 'nameData.firstName', include: true },
    {
      id: 'email',
      label: 'Email',
      value: 'mira@example.test',
      origin: 'contactData.email',
      existing: true,
      include: false,
    },
    { id: 'employer', label: 'Job 1 · Company', reason: 'Check row order · complete manually' },
  ],
}

export default {
  title: 'Chrome/Autofill',
  component: AutofillView,
  decorators: [
    (Story) =>
      createElement(
        'main',
        { className: 'panel', style: { maxWidth: 340 } },
        createElement('style', null, popup + panel),
        createElement(Story),
      ),
  ],
  args: {
    job: { company: 'Studio', title: 'Designer', externalId: 'R42', link: 'https://employer.test/jobs/R42' },
    busy: false,
    error: '',
    results: [],
    changeAnswer: idle,
    close: idle,
    fill: idle,
    start: idle,
  },
}
export const Empty = {}
export const Loading = { args: { busy: true } }
export const ErrorState = { args: { error: 'Form or session changed. Check the page and review again.' } }
export const Focused = {
  args: { review },
  play: async ({ canvasElement }) => {
    await userEvent.click(within(canvasElement).getByLabelText('First name'))
  },
}
export const Outcomes = {
  args: {
    results: [
      { id: 'phone', text: 'Phone · Changed · check validation' },
      { id: 'email', text: 'Email · Skipped · kept existing' },
    ],
  },
}

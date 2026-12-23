import React from 'react';
import { render } from '@testing-library/react-native';
import { OfflineFeedView } from '../../src/offlineFeed/OfflineFeedView';
import { GENERATED_LABEL } from '../../src/offlineFeed/feedTypes';

it('renders a generated post with the generated label', () => {
  const view = render(
    <OfflineFeedView
      feed={{
        id: 'feed-1',
        topic: 'bread',
        createdAt: 0,
        posts: [{
          id: 'p1',
          channel: 'sourdough',
          author: 'flour_fan',
          title: 'My starter smells like pears',
          body: 'Fed it twice today.',
          comments: [{ author: 'oven_ok', body: 'Normal.' }],
          generated: true,
        }],
      }}
    />,
  );
  expect(view.getByText('My starter smells like pears')).toBeTruthy();
  expect(view.getByTestId('feed-fiction-banner').props.children).toMatch(/invented fiction/i);
  expect(view.getByTestId('feed-generated-label').props.children).toBe(GENERATED_LABEL);
});

import React from 'react';
import { render, fireEvent } from '@testing-library/react-native';
import { OntologyScreen } from '../../src/ontology/OntologyScreen';
import { useOntology } from '../../src/ontology/ontologyStore';

jest.mock('@react-navigation/native', () => ({ ...jest.requireActual('@react-navigation/native'), useNavigation: () => ({ goBack: jest.fn() }) }));

beforeEach(() => useOntology.setState({ things: [], links: [] }));

it('adds a person, links them to a project and lists both', () => {
  const screen = render(<OntologyScreen />);
  expect(screen.getByTestId('ontology-empty')).toBeTruthy();
  fireEvent.changeText(screen.getByTestId('ontology-name'), 'Mara');
  fireEvent.changeText(screen.getByTestId('ontology-relation'), 'works on');
  fireEvent.changeText(screen.getByTestId('ontology-to'), 'Lighthouse');
  fireEvent.press(screen.getByTestId('ontology-add'));
  expect(useOntology.getState().things.map((t) => t.name)).toEqual(['Mara', 'Lighthouse']);
  expect(useOntology.getState().things[0].kind).toBe('person');
  expect(screen.getByTestId('ontology-mara')).toBeTruthy();
  expect(screen.getAllByText(/Mara works on Lighthouse/).length).toBe(2);
});

it('says why an add was refused', () => {
  const screen = render(<OntologyScreen />);
  fireEvent.changeText(screen.getByTestId('ontology-name'), 'Mara');
  fireEvent.changeText(screen.getByTestId('ontology-relation'), 'is');
  fireEvent.changeText(screen.getByTestId('ontology-to'), 'mara');
  fireEvent.press(screen.getByTestId('ontology-add'));
  expect(screen.getByTestId('ontology-message').props.children).toContain('itself');
});

import React from 'react';
import { render,fireEvent } from '@testing-library/react-native';
import { ExtractionReview } from '../../../src/workflows/ExtractionReviewView';
import { matchExtraction } from '../../../src/workflows/extraction';

it('opens correction controls and sends only the explicit field and quote for review',()=>{
 const change=jest.fn();
 const view=render(<ExtractionReview source="Total: $5" rows={[{record:1,cells:matchExtraction([],'Total: $5',['Total'])}]} busy={false} onChange={change}/>);
 fireEvent.press(view.getByTestId('extract-edit-1-Total'));
 fireEvent.changeText(view.getByTestId('extract-edit-value'),'$5');
 fireEvent.changeText(view.getByTestId('extract-edit-quote'),'Total: $5');
 fireEvent.press(view.getByTestId('extract-edit-save'));
 expect(change).toHaveBeenCalledWith({record:1,field:'Total',value:'$5',quote:'Total: $5'});
 fireEvent.press(view.getByTestId('extract-omit-1-Total'));
 expect(change).toHaveBeenCalledWith({record:1,field:'Total',omit:true});
});

/** Registers the built-in widgets and the standalone Widget screen. Imported once at start (extraScreens.ts). */
import { registerScreen } from '../../../navigation/screenRegistry';
import { registerWidget } from '../registry';
import { WidgetScreen } from '../WidgetScreen';
import { CALCULATOR_WIDGET } from './CalculatorWidget';

registerWidget(CALCULATOR_WIDGET);
registerScreen({ name: 'Widget', component: WidgetScreen });

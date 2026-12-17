/** Registers the Tools library screen and the existing screens it offers as utilities. Imported once from extraScreens.ts. */
import { registerScreen } from '../navigation/screenRegistry';
import { ToolsLibraryScreen } from './ToolsLibraryScreen';
import { registerAppUtilities } from './appUtilities';
import { ModelManagerScreen } from '../modelManager/ModelManagerScreen';
import { MemoryCenterScreen } from '../memoryCenter/MemoryCenterScreen';

registerAppUtilities();
registerScreen({ name: 'ToolsLibrary', component: ToolsLibraryScreen });
registerScreen({ name: 'ModelManager', component: ModelManagerScreen });
registerScreen({ name: 'MemoryCenter', component: MemoryCenterScreen });

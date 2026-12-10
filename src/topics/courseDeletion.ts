import {Alert} from 'react-native';
import type {useUndo} from '../components/UndoRow';
import {courseRecoverable,useTrash} from '../trash/trash';
import {useTopics,type Course} from './store';

export function requestCourseDeletion(c:Course,undo:ReturnType<typeof useUndo>,remove:(id:string)=>void):void {
  if(!courseRecoverable(c)){
    Alert.alert('Delete course permanently?','Courses in protected or unavailable projects are never copied into Recently deleted.',[{text:'Cancel',style:'cancel'},{text:'Delete',style:'destructive',onPress:()=>remove(c.id)}]);
    return;
  }
  undo.remove(c.title,()=>{useTrash.getState().add({kind:'course',originalId:c.id,title:c.title,payload:c});remove(c.id);},()=>{
    if(!courseRecoverable(c))return;
    useTopics.setState(s=>({courses:s.courses.some(x=>x.id===c.id)?s.courses:[c,...s.courses]}));
    useTrash.getState().discard(useTrash.getState().items.find(i=>i.kind==='course'&&i.originalId===c.id)?.id??'');
  });
}

import AsyncStorage from '@react-native-async-storage/async-storage';
import {sha256} from 'js-sha256';
import {validHistoryCheckpoint,type HistoryCheckpoint} from './reportHistoryReview';

/** Only indices, counts and a content digest; never duplicate report or lesson text in a persisted scan. */
const key=(subjectId:string)=>`atlas-history-review-checkpoint-v1:${sha256(subjectId)}`;
export async function readHistoryCheckpoint(subjectId:string):Promise<HistoryCheckpoint|undefined>{
  try{
    const raw=await AsyncStorage.getItem(key(subjectId));
    if(!raw||raw.length>128*1024)return undefined;
    const parsed:unknown=JSON.parse(raw);
    return validHistoryCheckpoint(parsed)?parsed:undefined;
  }catch{return undefined;}
}
export async function saveHistoryCheckpoint(subjectId:string,checkpoint:HistoryCheckpoint):Promise<void>{
  if(!validHistoryCheckpoint(checkpoint))throw new Error('Invalid historical review checkpoint.');
  await AsyncStorage.setItem(key(subjectId),JSON.stringify(checkpoint));
}
export async function clearHistoryCheckpoint(subjectId:string):Promise<void>{
  await AsyncStorage.removeItem(key(subjectId));
}

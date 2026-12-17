import { ME } from './attribution';

// Who is acting on this device, for the attribution of goal steps: the signed-in
// account's id, or 'me' when signed out. Set by the app shell (PersonSync).
let current: string = ME;

export const getActor = () => current;
export const setActor = (id: string | null | undefined) => {
  current = id || ME;
};

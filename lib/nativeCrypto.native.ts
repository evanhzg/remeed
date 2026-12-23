import * as Crypto from 'expo-crypto';
import { addCrypto } from './cryptoShim';

addCrypto(globalThis, Crypto);

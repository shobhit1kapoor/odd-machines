import {getStore} from '@netlify/blobs';
import {createWorkshopHandler} from './workshop';
import type {GiftRoom} from '../giftWorkshopTypes';

// Netlify Server owns the API and keeps live SSE subscriptions in memory.
// Strong, conditional Blobs writes retain rooms across deploys and restarts.
export default createWorkshopHandler(() => {
  const store = getStore({name: 'odd-machines-gift-workshop-v1', consistency: 'strong'});
  return {
    async read(key) {
      const row = await store.getWithMetadata(key, {type: 'json'});
      if (!row) return null;
      if (!row.etag) throw new Error('Room storage did not provide a revision');
      return {data: row.data as GiftRoom, etag: row.etag};
    },
    async write(key, room, condition) {
      return await store.setJSON(key, room, condition);
    },
  };
}, [
  'https://odd-machines.netlify.app',
  process.env.URL, process.env.DEPLOY_URL, process.env.DEPLOY_PRIME_URL,
  ...(process.env.NETLIFY_DEV === 'true' ? ['http://localhost:8888', 'http://127.0.0.1:8888'] : []),
].filter((origin): origin is string => Boolean(origin)));

export const config = {path: '/api/workshop/*', size: 'small', scale: {min: 0, max: 1}};

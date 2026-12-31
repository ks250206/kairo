import {simulate} from './engine.mjs';
self.onmessage = ({data}) => {
  try {
    self.postMessage(simulate(data.text, data.wave));
  } catch (error) {
    self.postMessage({tag: 'Err', value: String(error)});
  }
};

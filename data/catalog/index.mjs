import games from './games.json' with { type: 'json' };
import creative from './creative.json' with { type: 'json' };
import audio from './audio.json' with { type: 'json' };
import dev from './dev.json' with { type: 'json' };
import engineering from './engineering.json' with { type: 'json' };
import productivity from './productivity.json' with { type: 'json' };
import os from './os.json' with { type: 'json' };

const catalog = [...games, ...creative, ...audio, ...dev, ...engineering, ...productivity, ...os];
export default catalog;

/** The product shot. Purely decorative: the captions beside it carry the meaning. */
export function Machine() {
  return (
    <div className="scene" aria-hidden>
      <div className="slab s-machine"><i className="face front" /><i className="face side" /><i className="face top" /></div>
      <div className="slab s-models">
        <i className="face front" /><i className="face side" />
        <div className="face top"><i className="die" /><i className="die" /><i className="die" /><i className="die" /><i className="die" /></div>
      </div>
      <div className="slab s-gateway">
        <i className="face front" /><i className="face side" />
        <div className="face top"><i className="slot" /><i className="slot" /><i className="slot" /></div>
      </div>
      <div className="beam"><i /></div>
      <div className="slab s-request">
        <i className="face front" /><i className="face side" />
        <div className="face top"><code>{'POST /v1/chat/completions\n{ "model": "qwen3.5:2b" }'}</code></div>
      </div>
    </div>
  );
}

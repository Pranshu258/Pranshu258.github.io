import { LuArrowUpRight } from 'react-icons/lu';
import cedArchitectureSvg from './ced-architecture.svg?raw';
import '../../styles/causalencoderdecoder.css';

export default function CausalEncoderDecoder() {
    return (
        <div>
            <p>
                In a conventional decoder-only transformer, processing an uncached prompt requires running it through every layer. Each layer builds its KV cache from its own incoming hidden states, which depend on the preceding layer's output. A Causal Encoder Decoder (CED) changes this dependency so most prompt tokens can bypass the later layers' full computation.
            </p>
            <h3>Architecture</h3>
            <p>
                CED divides the layers into an earlier encoder group and a later decoder group. Both groups use causal attention: a token can attend to itself and earlier tokens, but not future tokens. Unlike a conventional bidirectional encoder, this encoder cannot see the full sequence from every position.
            </p>
            <p>
                The decoder derives its global keys and values directly from the encoder's final hidden representation, rather than from the outputs of preceding decoder layers. Sharing this source representation does not require identical global KV tensors: layer-specific projections can produce different tensors from the same encoder output. DeepSeek's accompanying CSA2 optimization additionally shares global KV across some layers.
            </p>
            <p>
                DeepSeek's CED also retains local sliding-window attention. Unlike global KV, local KV is computed from each layer's own incoming hidden states. This means a recent window of prompt tokens still needs decoder computation to prepare the local state.
            </p>
            <figure className="ced-figure">
                <div className="ced-diagram-scroll" role="region" aria-label="DeepSeek-V4.1-Flash architecture">
                    <div dangerouslySetInnerHTML={{ __html: cedArchitectureSvg }} />
                </div>
                <figcaption>
                    Original schematic of the architecture reported in Figure 3 of the DeepSeek-V4.1-Flash paper
                    (zero-based layer numbers). CSA2(r, mode) denotes compression ratio r and the KV/index reuse mode;
                    every layer also includes local SWA (window 128).
                    Solid arrows trace embeddings and hidden states; dashed arrows show KV, memory, indexing,
                    and speculative-drafting dependencies. The active-token path into the decoder carries only
                    the last up-to-128 prompt states during prefill, but every generated token during decode.
                    DSpark is optional, not part of the mandatory next-token path.
                </figcaption>
            </figure>
            <h3>Prefill Computation</h3>
            <p>
                For example, consider a model with a 20-layer encoder:
            </p>
            <ol>
                <li>
                    Run encoder layers 0 through 19 for every prompt token. Denote the final encoder output for token t as e_t.
                </li>
                <li>
                    Project each e_t into decoder global KV and store the results in the global KV caches, reusing those caches across layers where CSA2 sharing applies.
                </li>
                <li>
                    Prepare the decoder's local KV state. DeepSeek's Decoder SWA Bounded Replay processes only the most recent sliding-window-sized suffix of the prompt to approximately reconstruct that state, rather than running the entire prompt through the decoder.
                </li>
                <li>
                    Use the decoder output at the final prompt position to predict the first output token.
                </li>
            </ol>
            <h3>Autoregressive Decoding</h3>
            <p>
                Each newly generated token still passes through both groups of layers:
            </p>
            <ol>
                <li>
                    Feed the generated token through the encoder to obtain its encoder output.
                </li>
                <li>
                    Prepare its decoder global KV from that encoder output, then continue through the decoder layers, updating their local KV caches.
                </li>
                <li>
                    Use the final decoder output to predict the next token, and repeat.
                </li>
            </ol>
            <h3>Performance Implications and Tradeoffs</h3>
            <p>
                CED primarily accelerates prefill, not decode. It is particularly useful for input-heavy workloads such as coding agents, which consume large codebases, tool results, and conversation transcripts before producing a relatively short answer. A shallower encoder can save more prefill work, but may weaken the representation available to the decoder, creating a cost-quality tradeoff.
            </p>
            <p>
                A useful mental model is prefill early exit: read most of the context through a shallower computation path, but retain the deeper path for generating the answer. This requires an architecture trained for that dependency structure; it is not simply truncating an ordinary model at inference time.
            </p>
            <hr></hr>
            <h3 className="headings">References</h3>
            <ol>
                <li>
                    <a style={{ textAlign: 'left', fontSize: 'inherit' }}
                        href="https://arxiv.org/pdf/2609.19969v1">
                        DeepSeek-V4.1-Flash: Pushing the Limits of KV Cache Compression <LuArrowUpRight aria-hidden="true" />
                    </a>
                </li>
            </ol>
        </div>
    )
}

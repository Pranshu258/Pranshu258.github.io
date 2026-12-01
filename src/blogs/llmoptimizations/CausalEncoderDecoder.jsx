import { LuArrowUpRight } from 'react-icons/lu';
import Eq from './Eq';
import cedArchitectureSvg from './ced-architecture.svg?raw';
import '../../styles/causalencoderdecoder.css';

const referenceUrls = {
    deepseek: 'https://arxiv.org/pdf/2609.19969v1',
    mhc: 'https://arxiv.org/abs/2512.24880',
    engram: 'https://arxiv.org/abs/2601.07372',
    moe: 'https://arxiv.org/abs/2401.06066',
    transformer: 'https://arxiv.org/abs/1706.03762',
};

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
                    DeepSeek-V4.1-Flash architecture. Solid arrows show the main computation path;
                    dashed arrows show supporting connections. Multipliers indicate repeated layers or groups.
                </figcaption>
            </figure>
            <h3>Prefill Computation</h3>
            <p>
                For example, consider a model with a 20-layer encoder:
            </p>
            <ol>
                <li>
                    Run encoder layers 0 through 19 for every prompt token. Denote the final encoder output for token <Eq tex="t" /> as <Eq tex="e_t" />.
                </li>
                <li>
                    Project each <Eq tex="e_t" /> into decoder global KV and store the results in the global KV caches, reusing those caches across layers where CSA2 sharing applies.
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
            <h3>Performance Implications</h3>
            <p>
                CED primarily accelerates prefill, not decode. It is particularly useful for input-heavy workloads such as coding agents, which consume large codebases, tool results, and conversation transcripts before producing a relatively short answer. A shallower encoder can save more prefill work, but may weaken the representation available to the decoder, creating a cost-quality tradeoff.
            </p>
            <p>
                A useful mental model is prefill early exit: read most of the context through a shallower computation path, but retain the deeper path for generating the answer. This requires an architecture trained for that dependency structure; it is not simply truncating an ordinary model at inference time.
            </p>
            <hr></hr>
            <h3 className="headings" id="ced-diagram-terms">Glossary</h3>
            <p>
                This original schematic is based on Figure 3 of the DeepSeek-V4.1-Flash paper.
                Layer numbers start at 0. <a href={referenceUrls.deepseek}>[1]</a>
            </p>
            <ul>
                <li>
                    <strong>Embeddings, hidden states, and output projection.</strong> Text embeddings represent
                    tokens as vectors. Transformer layers update these vectors into hidden states. The output
                    projection converts the final decoder states into vocabulary scores for predicting the next
                    token. <a href={referenceUrls.transformer}>[5]</a>
                </li>
                <li>
                    <strong>KV (keys and values).</strong> These are the representations that attention reads,
                    stored in a KV cache to avoid recomputing them. Decoder global KV comes from the final
                    encoder states, while local KV is produced separately in each layer.
                    {' '}<a href={referenceUrls.deepseek}>[1, Section 2.2]</a>
                </li>
                <li>
                    <strong>SWA (Sliding Window Attention).</strong> Local attention over a fixed-size window
                    of recent tokens. Every layer retains SWA; the first two encoder layers use it without
                    global attention. <a href={referenceUrls.deepseek}>[1, Sections 2.1 and 2.2]</a>
                </li>
                <li>
                    <strong>CSA2 (Compressed Sparse Attention 2).</strong> Global attention that supports token
                    compression, sparse selection of cached entries, and sharing across layers.
                    In <Eq tex={String.raw`\mathrm{CSA2}(r,\text{mode})`} />, <Eq tex="r" /> is the token
                    compression ratio: 2 combines pairs of tokens into cache entries, while 1 leaves them
                    uncompressed. The mode controls cache and selection reuse.
                    {' '}<a href={referenceUrls.deepseek}>[1, Section 2.3]</a>
                </li>
                <li>
                    <strong>Full, Reindex, and Reuse modes.</strong>
                    <ul>
                        <li><strong>Full:</strong> builds global KV and selects entries for attention.</li>
                        <li><strong>Reindex:</strong> reuses global KV but computes a fresh selection of entries.</li>
                        <li><strong>Reuse:</strong> reuses both global KV and the latest selection of entries.</li>
                    </ul>
                    In every mode, attention queries and local SWA KV are still computed in the current layer.
                    {' '}<a href={referenceUrls.deepseek}>[1, Section 2.3.1]</a>
                </li>
                <li>
                    <strong>Hierarchical sparse indexer and candidate pool.</strong> The first decoder Full
                    layer builds a shared pool of cache positions. Later Reindex layers search only this pool
                    when selecting entries for attention. The pool contains cache positions, not proposed
                    output tokens. <a href={referenceUrls.deepseek}>[1, Section 2.3.2]</a>
                </li>
                <li>
                    <strong>MoE (Mixture of Experts).</strong> A feed-forward layer that routes each token
                    to a small subset of expert networks. DeepSeekMoE combines these routed experts with
                    shared experts. <a href={referenceUrls.moe}>[4]</a>
                </li>
                <li>
                    <strong>Single-Pass mHC (Manifold-Constrained Hyper-Connections).</strong> A
                    residual-connection scheme that mixes several hidden-state streams. The single-pass
                    variant uses mixing coefficients from the previous block, enabling kernel fusion that
                    reduces memory traffic. <a href={referenceUrls.deepseek}>[1, Section 2.4.1]</a>
                    {' '}<a href={referenceUrls.mhc}>[2]</a>
                </li>
                <li>
                    <strong>Engram.</strong> A learned lookup memory keyed by short token sequences. It
                    supplies stored features to selected layers, complementing the transformer's computation.
                    {' '}<a href={referenceUrls.deepseek}>[1, Section 2.4.2]</a>
                    {' '}<a href={referenceUrls.engram}>[3]</a>
                </li>
                <li>
                    <strong>DSpark.</strong> An optional speculative-decoding module that drafts candidate
                    tokens for the main model to verify. It can accelerate generation, but is not part of the
                    mandatory encoder-decoder path. <a href={referenceUrls.deepseek}>[1, Section 2.4.3]</a>
                </li>
                <li>
                    <strong>Vision encoder, pixel unshuffle, and MLP projector.</strong> The vision encoder
                    extracts image features. Pixel unshuffle rearranges 3-by-3 feature neighborhoods into
                    channels. An MLP (multi-layer perceptron) then maps these features into visual embeddings
                    that the language model can process alongside text.
                    {' '}<a href={referenceUrls.deepseek}>[1, Section 2.1.1]</a>
                </li>
                <li>
                    <strong>Active-token path.</strong> During prefill, a bounded suffix of prompt states
                    is replayed through the decoder to approximately rebuild local attention state. During
                    decoding, every generated token passes through both encoder and decoder.
                    {' '}<a href={referenceUrls.deepseek}>[1, Sections 2.2 and 3.2.2]</a>
                </li>
            </ul>
            <hr></hr>
            <h3 className="headings">References</h3>
            <ol>
                <li id="ced-ref-deepseek">
                    <a style={{ textAlign: 'left', fontSize: 'inherit' }}
                        href={referenceUrls.deepseek}>
                        DeepSeek-V4.1-Flash: Pushing the Limits of KV Cache Compression <LuArrowUpRight aria-hidden="true" />
                    </a>
                </li>
                <li id="ced-ref-mhc">
                    <a style={{ textAlign: 'left', fontSize: 'inherit' }}
                        href={referenceUrls.mhc}>
                        mHC: Manifold-Constrained Hyper-Connections <LuArrowUpRight aria-hidden="true" />
                    </a>
                </li>
                <li id="ced-ref-engram">
                    <a style={{ textAlign: 'left', fontSize: 'inherit' }}
                        href={referenceUrls.engram}>
                        Conditional Memory via Scalable Lookup: A New Axis of Sparsity for Large Language Models <LuArrowUpRight aria-hidden="true" />
                    </a>
                </li>
                <li id="ced-ref-moe">
                    <a style={{ textAlign: 'left', fontSize: 'inherit' }}
                        href={referenceUrls.moe}>
                        DeepSeekMoE: Towards Ultimate Expert Specialization in Mixture-of-Experts Language Models <LuArrowUpRight aria-hidden="true" />
                    </a>
                </li>
                <li id="ced-ref-transformer">
                    <a style={{ textAlign: 'left', fontSize: 'inherit' }}
                        href={referenceUrls.transformer}>
                        Attention Is All You Need <LuArrowUpRight aria-hidden="true" />
                    </a>
                </li>
            </ol>
        </div>
    )
}

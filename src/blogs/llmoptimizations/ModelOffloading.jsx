import React, { useEffect } from 'react';
import { SiNvidia, SiHuggingface } from 'react-icons/si';
import offloadFlowSvg from './offload-chart.svg?raw';
import Prism from '../../prism';
import 'prismjs/components/prism-python';
import 'prismjs/components/prism-c';
import 'prismjs/components/prism-cpp';
import 'prismjs/components/prism-bash';
import '../../styles/prism.css';

function MermaidDiagram({ svg }) {
    return (
        <div
            className="mermaid-diagram"
            dangerouslySetInnerHTML={{ __html: svg }}
            style={{ overflowX: 'auto', margin: '1.5rem 0', display: 'flex', justifyContent: 'center', borderRadius: '0.5rem', padding: '1rem' }}
        />
    );
}

export default function WeightStreaming() {
    useEffect(() => {
        Prism.highlightAll();
    }, []);
    return (
        <div>
            <p>
                Large language models frequently exceed what a single GPU can hold in VRAM. Model offloading &mdash; also called weight streaming &mdash; addresses this by keeping parameters in a slower, cheaper storage tier (CPU, RAM, or disk) and pulling them onto the accelerator only for the duration of a module&rsquo;s forward pass. Once the forward pass completes, the weights are evicted and the reclaimed memory is available for the next module. The result is the ability to run models whose total parameter count exceeds VRAM, at the cost of added transfer latency.
            </p>
            <h2><SiNvidia style={{ verticalAlign: 'middle', marginRight: '0.4em', marginBottom: '0.1em' }} />Nvidia TensorRT-LLM</h2>
            <div className="llm-callout">
                <p>
                    TensorRT-LLM is NVIDIA&rsquo;s open-source library for optimising LLM inference on NVIDIA GPUs.
                    It wraps TensorRT to auto-generate fused CUDA kernels, supports tensor and pipeline parallelism,
                    and exposes high-level Python APIs for compiling a model checkpoint into a serialised inference
                    engine. The compiled engine is hardware-specific and version-locked, but in return delivers
                    near-peak GPU throughput with first-class support for quantisation, paged KV-caches, and
                    in-flight batching.
                </p>
            </div>
            <p>
                In TensorRT-LLM, weight streaming is a two-phase mechanism: a build-time flag and a runtime
                budget.
            </p>
            <p>
                At <strong>build time</strong>, the <code>WEIGHT_STREAMING</code> builder flag is set. This causes TensorRT to annotate eligible weight tensors in the serialised engine as streamable and record their total byte size. The flag is exposed as a simple boolean field on <code>BuildConfig</code>.
            </p>
            <p>
                By default, TRT-LLM replaces every
                matrix-multiply (GEMM) with a custom fused CUDA plugin that delivers better throughput by
                tiling and fusing operations at the kernel level. The trade-off is that the plugin owns its
                weight tensors internally — TensorRT has no visibility into them, so they cannot be tagged as
                streamable and are pinned to the GPU regardless of the budget. Therefore, in order for the tensors to be streamable, they plugin has to be disabled using <code>--gemm_plugin disable</code> flag.
            </p>
            <p>
                At <strong>runtime</strong>, TRT-LLM converts a user-supplied percentage <code>(0.0-1.0)</code> into an
                absolute byte budget and passes it to TensorRT before any execution contexts are created. The
                C++ and Python paths do exactly the same thing via their respective TensorRT bindings:
            </p>
            <p>
                Setting <code>gpuWeightsPercent = 1.0</code> (the default) disables
                streaming entirely; <code>0.0</code> keeps all streamable weights on CPU and transfers them
                just-in-time.
            </p>
            <pre><code className="language-bash">{`# 1. Build the engine with weight streaming enabled
trtllm-build \\
    --checkpoint_dir /tmp/llama_7b/trt_ckpt/fp16/1-gpu/ \\
    --output_dir /tmp/llama_7b/trt_engines/fp16/1-gpu/ \\
    --weight_streaming \\
    --gemm_plugin disable \\
    --max_batch_size 128 \\
    --max_input_len 512 \\
    --max_seq_len 562

# 2. Run with 20% of streamable weights kept on GPU (80% streamed from CPU)
python3 examples/summarize.py \\
    --engine_dir /tmp/llama_7b/trt_engines/fp16/1-gpu/ \\
    --hf_model_dir llama-7b-hf/ \\
    --data_type fp16 \\
    --gpu_weights_percent 0.2`}
            </code></pre>
            <br></br>
            <p>
                Once the budget is set, TensorRT manages streaming transparently, before each layer it checks whether its weights are in GPU memory, if not, it transfers them from pinned CPU RAM over PCIe, and evicts weights from other layers if the budget is exhausted. The implementation of streaming mechanism is not open source and lives inside the propreitary TensorRT library. 
            </p>
            <p>
                In the next section, we will look at HuggingFace Accelerate (open source) for streaming internals.
            </p>
            <h2><SiHuggingface style={{ verticalAlign: 'middle', marginRight: '0.4em', marginBottom: '0.1em' }} />HuggingFace Accelerate</h2>
            <div className="llm-callout">
                <p>
                    HuggingFace Accelerate is a lightweight library that makes PyTorch models portable across
                    hardware configurations &mdash; single GPU, multi-GPU, TPU, or CPU &mdash; with minimal code
                    changes. Beyond distributed training, it ships a collection of memory-management utilities:
                    model sharding across devices, mixed-precision helpers, and CPU/disk offloading hooks that
                    work on <em>any</em> PyTorch module without recompilation or a special build step.
                </p>
            </div>
            <p>
                Unlike TRT-LLM&rsquo;s closed-source streaming internals, Accelerate implements model offloading
                entirely in pure Python, making the mechanics fully inspectable. The public API &mdash;{' '}
                <code>cpu_offload</code>, <code>disk_offload</code>, <code>dispatch_model</code> &mdash; sits on
                top of a hook-attachment layer that walks the module tree and configures each layer. The
                streaming engine itself is a class called <code>AlignDevicesHook</code>, backed by a lazy
                mapping object (<code>OffloadedWeightsLoader</code>) that reads from whichever storage tier
                is in use. A low-level utility, <code>set_module_tensor_to_device</code>, performs the
                actual tensor moves, handling edge cases like quantised types and shared weight pointers.
            </p>
            <p>
                For each module that needs to stream its weights, Accelerate silently replaces the module&rsquo;s
                normal <code>forward</code> method with a thin wrapper. The wrapper runs three steps in
                sequence: load, compute, evict. The original forward logic is preserved and called unchanged
                in the middle &mdash; the module itself has no idea any of this is happening.
            </p>
            <MermaidDiagram svg={offloadFlowSvg} />
            <p>
                There are three phases to the hook lifecycle:
            </p>
            <ol>
                <li>
                    <strong>Initialisation</strong> &mdash; when a hook is first attached, all of the
                    module&rsquo;s parameters are snapshotted and the live tensors are replaced with{' '}
                    <em>meta</em> placeholders. A meta tensor is a ghost: it carries the right shape and
                    data type, but has no backing memory. In its idle state an offloaded module occupies
                    essentially zero VRAM.
                </li>
                <li>
                    <strong>Pre-forward</strong> &mdash; just before the module runs, the hook fetches
                    each weight from the store and copies it onto the GPU, replacing the meta placeholder.
                    Input tensors are moved to the same device. At this point the module has everything it
                    needs to execute.
                </li>
                <li>
                    <strong>Post-forward</strong> &mdash; immediately after the forward returns, every
                    parameter is swapped back to a meta placeholder and the GPU memory is released.
                </li>
            </ol>
            <pre>
                <code className="language-python">
                    {
`@_compiler_disable
def pre_forward(self, module, *args, **kwargs):
    if self.prev_module_hook is not None and isinstance(self.prev_module_hook, UserCpuOffloadHook):
        prev_module = self.prev_module_hook.model
        prev_device = next(prev_module.parameters()).device

        # Only offload the previous module if it is not already on CPU.
        if prev_device != torch.device("cpu"):
            self.prev_module_hook.offload()
            clear_device_cache()

    # If the current device is already the self.execution_device, we can skip the transfer.
    current_device = next(module.parameters()).device
    if current_device == self.execution_device:
        return args, kwargs

    module.to(self.execution_device)
    return send_to_device(args, self.execution_device), send_to_device(kwargs, self.execution_device)`
                    }
                </code>
            </pre>
            <small><i>Accelerate's implementation of pre-forward hook</i></small>
            <br></br><br></br>
            <p>
                The weight store is a lazy mapping object that never loads a tensor until it is actually
                requested. It supports three storage tiers, searched in priority order:
            </p>
            <ul>
                <li>
                    <strong>In-memory dictionary</strong> &mdash; weights held as plain CPU tensors in a
                    Python dict. Fast to read back, but still occupies CPU RAM. This is what{' '}
                    <code>cpu_offload()</code> uses.
                </li>
                <li>
                    <strong>Safetensors files</strong> &mdash; weights loaded on demand from{' '}
                    <code>.safetensors</code> files on disk. The file format allows reading individual
                    tensors without de-serialising the whole checkpoint, so only the weights for the layer
                    currently executing need to be read at any given moment.
                </li>
                <li>
                    <strong>Memory-mapped numpy files</strong> &mdash; weights stored as raw binary{' '}
                    <code>.dat</code> files on disk, accessed via OS memory-mapping. The OS streams pages
                    on demand without ever loading the full file into RAM. This is the backing store used by{' '}
                    <code>disk_offload()</code>, and makes it possible to run models far larger than
                    available system RAM.
                </li>
            </ul>
            <p>
                When a module&rsquo;s weights are spread across a deep tree of submodules, each sub-hook
                receives a <em>prefixed view</em> of the global store so it can look up{' '}
                <code>"weight"</code> while the backing store transparently maps that to the fully qualified
                path like <code>"transformer.h.3.mlp.weight"</code>.
            </p>
            <p>
                Accelerate exposes all of this through four entry points. <code>cpu_offload()</code>{' '}
                streams every module through CPU RAM. <code>disk_offload()</code> first serialises the
                weights to a directory as memory-mapped files, then streams from there &mdash; useful when
                the model doesn&rsquo;t fit in RAM. <code>dispatch_model()</code> is the most flexible:
                it accepts a per-layer device map so some layers can sit resident on GPU while others
                stream from RAM or disk simultaneously:
            </p>
            <pre><code className="language-python">{`from accelerate import dispatch_model
device_map = {
    "transformer.embed_tokens": "cuda:0",
    "transformer.h.0":          "cuda:0",  # always resident on GPU
    "transformer.h.1":          "cpu",     # streamed from CPU RAM
    "transformer.h.2":          "disk",    # streamed from disk
    "lm_head":                  "cuda:0",
}
model = dispatch_model(model, device_map=device_map)`}</code></pre>
            <br></br>
            <p>
                Finally, <code>load_checkpoint_and_dispatch()</code> combines loading with dispatch, so
                weights land directly in their target storage tier without ever materialising the full
                model in RAM.
            </p>
            <p>
                We can also pass <code>device_map="auto"</code>, to tell Accelerate to determine automatically where to put each layer of the model depending on the available resources:
                - first, it uses the maximum space available on the GPU(s)
                - if more space is needed, it will store the remaining weights on the CPU
                - if there is not enough RAM, it stores the remaining weights on the hard drive as memory-mapped tensors
            </p>
            
            <h2>Conclusion</h2>
            <p>
                Model offloading makes it possible to run models that exceed available GPU memory by streaming weights from slower storage tiers. The fundamental tradeoff is straightforward: you exchange memory capacity for added transfer latency. Whether that exchange is worthwhile depends on your hardware constraints, throughput requirements, and whether the model fits at all without offloading.
            </p>
            <p>
                TensorRT-LLM and HuggingFace Accelerate represent two different philosophies. TensorRT-LLM&rsquo;s approach is build-time annotation plus runtime budget control, delivering high throughput when PCIe bandwidth can keep up, but the streaming logic is closed-source and tightly coupled to TensorRT&rsquo;s execution engine. Accelerate, by contrast, is pure Python and works with any PyTorch module &mdash; no recompilation, no special build flags, and full transparency into the hook-attachment and lazy-loading machinery. The flexibility costs raw speed, but gains portability and introspection.
            </p>
            <p>
                For production inference on NVIDIA hardware where you need maximum throughput and are already using TensorRT, weight streaming is a tunable knob that lets you trade VRAM for latency in a controlled way. For research, prototyping, or heterogeneous hardware setups where you need to experiment with layer placement or run models that don&rsquo;t fit in RAM at all, Accelerate&rsquo;s device maps and disk offloading provide a zero-recompilation path to get things running. Both approaches work best when the model is bandwidth-bound rather than compute-bound &mdash; if your bottleneck is already the matrix multiplies, offloading will only make things slower.
            </p>
            
            <hr />
            <h3 className="headings">References</h3>
            <ol>
                <li>
                    <a style={{ textAlign: 'left', fontSize: 'inherit' }}
                       href="https://github.com/NVIDIA/TensorRT-LLM/blob/main/docs/source/legacy/advanced/weight-streaming.md">
                        TensorRT LLM - Running With Weight Streaming to Reduce GPU Memory Consumption
                    </a>
                </li>
                <li>
                    <a style={{ textAlign: 'left', fontSize: 'inherit' }}
                       href="https://github.com/huggingface/accelerate/blob/main/docs/source/concept_guides/big_model_inference.md">
                        HuggingFace Accelerate - Big Model Inference
                    </a>
                </li>
                <li>
                    <a style={{ textAlign: 'left', fontSize: 'inherit' }}
                       href="https://github.com/huggingface/accelerate/blob/main/src/accelerate/hooks.py">
                        HuggingFace Accelerate - Hooks
                    </a>
                </li>
            </ol>
        </div>
    );
}
import {
  useId,
  useState,
  type ComponentType,
  type CSSProperties,
  type ReactNode,
} from 'react'

import Ai360Color from '@lobehub/icons/es/Ai360/components/Color.js'
import Ai360Mono from '@lobehub/icons/es/Ai360/components/Mono.js'
import AlibabaColor from '@lobehub/icons/es/Alibaba/components/Color.js'
import AlibabaMono from '@lobehub/icons/es/Alibaba/components/Mono.js'
import AnthropicMono from '@lobehub/icons/es/Anthropic/components/Mono.js'
import AwsColor from '@lobehub/icons/es/Aws/components/Color.js'
import AwsMono from '@lobehub/icons/es/Aws/components/Mono.js'
import AzureColor from '@lobehub/icons/es/Azure/components/Color.js'
import AzureMono from '@lobehub/icons/es/Azure/components/Mono.js'
import AzureAIColor from '@lobehub/icons/es/AzureAI/components/Color.js'
import AzureAIMono from '@lobehub/icons/es/AzureAI/components/Mono.js'
import BaichuanColor from '@lobehub/icons/es/Baichuan/components/Color.js'
import BaichuanMono from '@lobehub/icons/es/Baichuan/components/Mono.js'
import BaiduColor from '@lobehub/icons/es/Baidu/components/Color.js'
import BaiduMono from '@lobehub/icons/es/Baidu/components/Mono.js'
import BedrockColor from '@lobehub/icons/es/Bedrock/components/Color.js'
import BedrockMono from '@lobehub/icons/es/Bedrock/components/Mono.js'
import BflMono from '@lobehub/icons/es/Bfl/components/Mono.js'
import ByteDanceColor from '@lobehub/icons/es/ByteDance/components/Color.js'
import ByteDanceMono from '@lobehub/icons/es/ByteDance/components/Mono.js'
import CerebrasColor from '@lobehub/icons/es/Cerebras/components/Color.js'
import CerebrasMono from '@lobehub/icons/es/Cerebras/components/Mono.js'
import ChatGLMColor from '@lobehub/icons/es/ChatGLM/components/Color.js'
import ChatGLMMono from '@lobehub/icons/es/ChatGLM/components/Mono.js'
import ClaudeColor from '@lobehub/icons/es/Claude/components/Color.js'
import ClaudeMono from '@lobehub/icons/es/Claude/components/Mono.js'
import CloudflareColor from '@lobehub/icons/es/Cloudflare/components/Color.js'
import CloudflareMono from '@lobehub/icons/es/Cloudflare/components/Mono.js'
import CohereColor from '@lobehub/icons/es/Cohere/components/Color.js'
import CohereMono from '@lobehub/icons/es/Cohere/components/Mono.js'
import DeepInfraColor from '@lobehub/icons/es/DeepInfra/components/Color.js'
import DeepInfraMono from '@lobehub/icons/es/DeepInfra/components/Mono.js'
import DeepSeekColor from '@lobehub/icons/es/DeepSeek/components/Color.js'
import DeepSeekMono from '@lobehub/icons/es/DeepSeek/components/Mono.js'
import DoubaoColor from '@lobehub/icons/es/Doubao/components/Color.js'
import DoubaoMono from '@lobehub/icons/es/Doubao/components/Mono.js'
import FireworksColor from '@lobehub/icons/es/Fireworks/components/Color.js'
import FireworksMono from '@lobehub/icons/es/Fireworks/components/Mono.js'
import FluxMono from '@lobehub/icons/es/Flux/components/Mono.js'
import GeminiColor from '@lobehub/icons/es/Gemini/components/Color.js'
import GeminiMono from '@lobehub/icons/es/Gemini/components/Mono.js'
import GemmaColor from '@lobehub/icons/es/Gemma/components/Color.js'
import GemmaMono from '@lobehub/icons/es/Gemma/components/Mono.js'
import GoogleColor from '@lobehub/icons/es/Google/components/Color.js'
import GoogleMono from '@lobehub/icons/es/Google/components/Mono.js'
import GrokMono from '@lobehub/icons/es/Grok/components/Mono.js'
import GroqMono from '@lobehub/icons/es/Groq/components/Mono.js'
import HailuoColor from '@lobehub/icons/es/Hailuo/components/Color.js'
import HailuoMono from '@lobehub/icons/es/Hailuo/components/Mono.js'
import HuggingFaceColor from '@lobehub/icons/es/HuggingFace/components/Color.js'
import HuggingFaceMono from '@lobehub/icons/es/HuggingFace/components/Mono.js'
import HunyuanColor from '@lobehub/icons/es/Hunyuan/components/Color.js'
import HunyuanMono from '@lobehub/icons/es/Hunyuan/components/Mono.js'
import InternLMColor from '@lobehub/icons/es/InternLM/components/Color.js'
import InternLMMono from '@lobehub/icons/es/InternLM/components/Mono.js'
import JimengColor from '@lobehub/icons/es/Jimeng/components/Color.js'
import JimengMono from '@lobehub/icons/es/Jimeng/components/Mono.js'
import JinaMono from '@lobehub/icons/es/Jina/components/Mono.js'
import KimiColor from '@lobehub/icons/es/Kimi/components/Color.js'
import KimiMono from '@lobehub/icons/es/Kimi/components/Mono.js'
import KlingColor from '@lobehub/icons/es/Kling/components/Color.js'
import KlingMono from '@lobehub/icons/es/Kling/components/Mono.js'
import LobeHubColor from '@lobehub/icons/es/LobeHub/components/Color.js'
import LobeHubMono from '@lobehub/icons/es/LobeHub/components/Mono.js'
import LumaColor from '@lobehub/icons/es/Luma/components/Color.js'
import LumaMono from '@lobehub/icons/es/Luma/components/Mono.js'
import MetaColor from '@lobehub/icons/es/Meta/components/Color.js'
import MetaMono from '@lobehub/icons/es/Meta/components/Mono.js'
import MidjourneyMono from '@lobehub/icons/es/Midjourney/components/Mono.js'
import MinimaxColor from '@lobehub/icons/es/Minimax/components/Color.js'
import MinimaxMono from '@lobehub/icons/es/Minimax/components/Mono.js'
import MistralColor from '@lobehub/icons/es/Mistral/components/Color.js'
import MistralMono from '@lobehub/icons/es/Mistral/components/Mono.js'
import MoonshotMono from '@lobehub/icons/es/Moonshot/components/Mono.js'
import NovitaColor from '@lobehub/icons/es/Novita/components/Color.js'
import NovitaMono from '@lobehub/icons/es/Novita/components/Mono.js'
import NvidiaColor from '@lobehub/icons/es/Nvidia/components/Color.js'
import NvidiaMono from '@lobehub/icons/es/Nvidia/components/Mono.js'
import OllamaMono from '@lobehub/icons/es/Ollama/components/Mono.js'
import OpenAIMono from '@lobehub/icons/es/OpenAI/components/Mono.js'
import OpenRouterColor from '@lobehub/icons/es/OpenRouter/components/Color.js'
import OpenRouterMono from '@lobehub/icons/es/OpenRouter/components/Mono.js'
import PerplexityColor from '@lobehub/icons/es/Perplexity/components/Color.js'
import PerplexityMono from '@lobehub/icons/es/Perplexity/components/Mono.js'
import QwenColor from '@lobehub/icons/es/Qwen/components/Color.js'
import QwenMono from '@lobehub/icons/es/Qwen/components/Mono.js'
import RunwayMono from '@lobehub/icons/es/Runway/components/Mono.js'
import SambaNovaColor from '@lobehub/icons/es/SambaNova/components/Color.js'
import SambaNovaMono from '@lobehub/icons/es/SambaNova/components/Mono.js'
import SiliconCloudColor from '@lobehub/icons/es/SiliconCloud/components/Color.js'
import SiliconCloudMono from '@lobehub/icons/es/SiliconCloud/components/Mono.js'
import SoraColor from '@lobehub/icons/es/Sora/components/Color.js'
import SoraMono from '@lobehub/icons/es/Sora/components/Mono.js'
import SparkColor from '@lobehub/icons/es/Spark/components/Color.js'
import SparkMono from '@lobehub/icons/es/Spark/components/Mono.js'
import StabilityColor from '@lobehub/icons/es/Stability/components/Color.js'
import StabilityMono from '@lobehub/icons/es/Stability/components/Mono.js'
import StepfunMono from '@lobehub/icons/es/Stepfun/components/Mono.js'
import SunoMono from '@lobehub/icons/es/Suno/components/Mono.js'
import TencentColor from '@lobehub/icons/es/Tencent/components/Color.js'
import TencentMono from '@lobehub/icons/es/Tencent/components/Mono.js'
import TogetherColor from '@lobehub/icons/es/Together/components/Color.js'
import TogetherMono from '@lobehub/icons/es/Together/components/Mono.js'
import VertexAIColor from '@lobehub/icons/es/VertexAI/components/Color.js'
import VertexAIMono from '@lobehub/icons/es/VertexAI/components/Mono.js'
import ViduColor from '@lobehub/icons/es/Vidu/components/Color.js'
import ViduMono from '@lobehub/icons/es/Vidu/components/Mono.js'
import VolcengineColor from '@lobehub/icons/es/Volcengine/components/Color.js'
import VolcengineMono from '@lobehub/icons/es/Volcengine/components/Mono.js'
import WenxinColor from '@lobehub/icons/es/Wenxin/components/Color.js'
import WenxinMono from '@lobehub/icons/es/Wenxin/components/Mono.js'
import XAIMono from '@lobehub/icons/es/XAI/components/Mono.js'
import YiColor from '@lobehub/icons/es/Yi/components/Color.js'
import YiMono from '@lobehub/icons/es/Yi/components/Mono.js'
import ZAIMono from '@lobehub/icons/es/ZAI/components/Mono.js'
import ZhipuColor from '@lobehub/icons/es/Zhipu/components/Color.js'
import ZhipuMono from '@lobehub/icons/es/Zhipu/components/Mono.js'

import { cn } from '@/lib/utils'

type LobeIconComponent = ComponentType<{
  size?: number | string
  style?: CSSProperties
  className?: string
}>

type BrandEntry = {
  id: string
  mono: LobeIconComponent
  color?: LobeIconComponent
  avatarBg?: string
}

function IconSub2api({ size = 20 }: { size?: number | string }) {
  const gradientId = useId()
  return (
    <svg
      xmlns='http://www.w3.org/2000/svg'
      viewBox='0 0 24 24'
      width={size}
      height={size}
      aria-hidden='true'
    >
      <defs>
        <linearGradient
          id={gradientId}
          x1='4'
          y1='4'
          x2='20'
          y2='20'
          gradientUnits='userSpaceOnUse'
        >
          <stop stopColor='#67EDB1' />
          <stop offset='.48' stopColor='#2FD3E1' />
          <stop offset='1' stopColor='#2E68EA' />
        </linearGradient>
      </defs>
      <g
        fill='none'
        stroke={`url(#${gradientId})`}
        strokeLinecap='round'
        strokeLinejoin='round'
        strokeWidth='2.7'
      >
        <path d='m19.25 7.65-2.55-3.2a1.33 1.33 0 0 0-1.03-.5H8.58c-.34 0-.67.13-.91.37L4.15 7.65c-.93.88-.6 1.52.65 2.3l9.55 5.97' />
        <path d='m4.75 16.35 2.55 3.2c.25.31.63.5 1.03.5h7.09c.34 0 .67-.13.91-.37l3.52-3.33c.93-.88.6-1.52-.65-2.3L9.65 8.08' />
      </g>
    </svg>
  )
}

const BRAND_ENTRIES: BrandEntry[] = [
  { id: 'OpenAI', mono: OpenAIMono, avatarBg: '#000000' },
  { id: 'Claude', mono: ClaudeMono, color: ClaudeColor, avatarBg: '#D97757' },
  { id: 'Anthropic', mono: AnthropicMono, avatarBg: '#191919' },
  { id: 'Gemini', mono: GeminiMono, color: GeminiColor, avatarBg: '#1a73e8' },
  { id: 'Gemma', mono: GemmaMono, color: GemmaColor, avatarBg: '#2E96FF' },
  { id: 'Google', mono: GoogleMono, color: GoogleColor, avatarBg: '#4285F4' },
  { id: 'VertexAI', mono: VertexAIMono, color: VertexAIColor, avatarBg: '#4285F4' },
  { id: 'DeepSeek', mono: DeepSeekMono, color: DeepSeekColor, avatarBg: '#4D6BFE' },
  { id: 'Qwen', mono: QwenMono, color: QwenColor, avatarBg: '#615CED' },
  { id: 'Alibaba', mono: AlibabaMono, color: AlibabaColor, avatarBg: '#FF6A00' },
  { id: 'Zhipu', mono: ZhipuMono, color: ZhipuColor, avatarBg: '#3859FF' },
  { id: 'ChatGLM', mono: ChatGLMMono, color: ChatGLMColor, avatarBg: '#4268FA' },
  { id: 'ZAI', mono: ZAIMono, avatarBg: '#16191E' },
  { id: 'Moonshot', mono: MoonshotMono, avatarBg: '#16191E' },
  { id: 'Kimi', mono: KimiMono, color: KimiColor, avatarBg: '#16191E' },
  { id: 'XAI', mono: XAIMono, avatarBg: '#111111' },
  { id: 'Grok', mono: GrokMono, avatarBg: '#111111' },
  { id: 'Meta', mono: MetaMono, color: MetaColor, avatarBg: '#1D65C1' },
  { id: 'Ollama', mono: OllamaMono, avatarBg: '#18181B' },
  { id: 'Mistral', mono: MistralMono, color: MistralColor, avatarBg: '#FA520F' },
  { id: 'Doubao', mono: DoubaoMono, color: DoubaoColor, avatarBg: '#0E7490' },
  { id: 'ByteDance', mono: ByteDanceMono, color: ByteDanceColor, avatarBg: '#325AB4' },
  { id: 'Volcengine', mono: VolcengineMono, color: VolcengineColor, avatarBg: '#1664FF' },
  { id: 'Minimax', mono: MinimaxMono, color: MinimaxColor, avatarBg: '#F23F5D' },
  { id: 'Hailuo', mono: HailuoMono, color: HailuoColor, avatarBg: '#2563EB' },
  { id: 'Wenxin', mono: WenxinMono, color: WenxinColor, avatarBg: '#167ADF' },
  { id: 'Baidu', mono: BaiduMono, color: BaiduColor, avatarBg: '#2932E1' },
  { id: 'Hunyuan', mono: HunyuanMono, color: HunyuanColor, avatarBg: '#0053E0' },
  { id: 'Tencent', mono: TencentMono, color: TencentColor, avatarBg: '#0052D9' },
  { id: 'Spark', mono: SparkMono, color: SparkColor, avatarBg: '#0070F0' },
  { id: 'Stepfun', mono: StepfunMono, avatarBg: '#000000' },
  { id: 'Yi', mono: YiMono, color: YiColor, avatarBg: '#003425' },
  { id: 'Cohere', mono: CohereMono, color: CohereColor, avatarBg: '#39594D' },
  { id: 'Perplexity', mono: PerplexityMono, color: PerplexityColor, avatarBg: '#22B8CD' },
  { id: 'Nvidia', mono: NvidiaMono, color: NvidiaColor, avatarBg: '#74B71B' },
  { id: 'Groq', mono: GroqMono, avatarBg: '#F55036' },
  { id: 'Azure', mono: AzureMono, color: AzureColor, avatarBg: '#0078D4' },
  { id: 'AzureAI', mono: AzureAIMono, color: AzureAIColor, avatarBg: '#0078D4' },
  { id: 'Flux', mono: FluxMono, avatarBg: '#18181B' },
  { id: 'Bfl', mono: BflMono, avatarBg: '#18181B' },
  { id: 'Midjourney', mono: MidjourneyMono, avatarBg: '#18181B' },
  { id: 'Suno', mono: SunoMono, avatarBg: '#18181B' },
  { id: 'Kling', mono: KlingMono, color: KlingColor, avatarBg: '#16A34A' },
  { id: 'Jimeng', mono: JimengMono, color: JimengColor, avatarBg: '#000000' },
  { id: 'Vidu', mono: ViduMono, color: ViduColor, avatarBg: '#22D5FF' },
  { id: 'Stability', mono: StabilityMono, color: StabilityColor, avatarBg: '#330066' },
  { id: 'Cloudflare', mono: CloudflareMono, color: CloudflareColor, avatarBg: '#F38020' },
  { id: 'Jina', mono: JinaMono, avatarBg: '#000000' },
  { id: 'Ai360', mono: Ai360Mono, color: Ai360Color, avatarBg: '#006FFB' },
  { id: 'Baichuan', mono: BaichuanMono, color: BaichuanColor, avatarBg: '#FF6933' },
  { id: 'InternLM', mono: InternLMMono, color: InternLMColor, avatarBg: '#1B3882' },
  { id: 'HuggingFace', mono: HuggingFaceMono, color: HuggingFaceColor, avatarBg: '#FFD21E' },
  { id: 'OpenRouter', mono: OpenRouterMono, color: OpenRouterColor, avatarBg: '#6467F2' },
  { id: 'SiliconCloud', mono: SiliconCloudMono, color: SiliconCloudColor, avatarBg: '#6E29F6' },
  { id: 'Together', mono: TogetherMono, color: TogetherColor, avatarBg: '#0F6FFF' },
  { id: 'Fireworks', mono: FireworksMono, color: FireworksColor, avatarBg: '#5019C5' },
  { id: 'Bedrock', mono: BedrockMono, color: BedrockColor, avatarBg: '#222F3E' },
  { id: 'Aws', mono: AwsMono, color: AwsColor, avatarBg: '#222F3E' },
  { id: 'Cerebras', mono: CerebrasMono, color: CerebrasColor, avatarBg: '#F15A29' },
  { id: 'SambaNova', mono: SambaNovaMono, color: SambaNovaColor, avatarBg: '#EE7624' },
  { id: 'DeepInfra', mono: DeepInfraMono, color: DeepInfraColor, avatarBg: '#0EA5E9' },
  { id: 'Novita', mono: NovitaMono, color: NovitaColor, avatarBg: '#23D57C' },
  { id: 'Sora', mono: SoraMono, color: SoraColor, avatarBg: '#0968DA' },
  { id: 'Runway', mono: RunwayMono, avatarBg: '#18181B' },
  { id: 'Luma', mono: LumaMono, color: LumaColor, avatarBg: '#000000' },
  { id: 'LobeHub', mono: LobeHubMono, color: LobeHubColor, avatarBg: '#18181B' },
  { id: 'Sub2API', mono: IconSub2api, color: IconSub2api, avatarBg: '#111827' },
]

const ENTRY_BY_ID = new Map(BRAND_ENTRIES.map((e) => [e.id.toLowerCase(), e]))

const KEYWORD_RULES: Array<{ test: RegExp; iconKey: string }> = [
  { test: /claude/i, iconKey: 'Claude.Color' },
  { test: /anthropic/i, iconKey: 'Anthropic' },
  {
    test: /openai|gpt|chatgpt|codex|dall-e|whisper|text-embedding|tts-|babbage|davinci|omni-moderation|(?:^|[^a-z0-9])o[134](?:[-_.]|$|[^a-z0-9])/i,
    iconKey: 'OpenAI',
  },
  { test: /sora/i, iconKey: 'Sora.Color' },
  { test: /gemma/i, iconKey: 'Gemma.Color' },
  { test: /vertex/i, iconKey: 'VertexAI.Color' },
  { test: /gemini|google|imagen|veo|palm|nano-banana/i, iconKey: 'Gemini.Color' },
  { test: /deepseek/i, iconKey: 'DeepSeek.Color' },
  { test: /qwen|qwq|qvq|tongyi|通义|dashscope|bailian/i, iconKey: 'Qwen.Color' },
  { test: /alibaba|阿里/i, iconKey: 'Alibaba.Color' },
  { test: /chatglm/i, iconKey: 'ChatGLM.Color' },
  { test: /zhipu|glm|智谱|bigmodel/i, iconKey: 'Zhipu.Color' },
  { test: /zai-org|^zai$/i, iconKey: 'ZAI' },
  { test: /kimi/i, iconKey: 'Kimi.Color' },
  { test: /moonshot/i, iconKey: 'Moonshot' },
  { test: /grok/i, iconKey: 'Grok' },
  { test: /xai|x-ai/i, iconKey: 'XAI' },
  { test: /meta|llama/i, iconKey: 'Meta.Color' },
  { test: /ollama/i, iconKey: 'Ollama' },
  { test: /mistral|mixtral|codestral|ministral|pixtral|magistral/i, iconKey: 'Mistral.Color' },
  { test: /doubao|豆包|seedance|seedream/i, iconKey: 'Doubao.Color' },
  { test: /volc/i, iconKey: 'Volcengine.Color' },
  { test: /bytedance|字节/i, iconKey: 'ByteDance.Color' },
  { test: /hailuo/i, iconKey: 'Hailuo.Color' },
  { test: /minimax|abab/i, iconKey: 'Minimax.Color' },
  { test: /wenxin|ernie|qianfan|文心/i, iconKey: 'Wenxin.Color' },
  { test: /baidu|百度/i, iconKey: 'Baidu.Color' },
  { test: /hunyuan|混元/i, iconKey: 'Hunyuan.Color' },
  { test: /tencent|腾讯/i, iconKey: 'Tencent.Color' },
  { test: /spark|iflytek|xunfei|星火|讯飞/i, iconKey: 'Spark.Color' },
  { test: /stepfun|step-|阶跃/i, iconKey: 'Stepfun' },
  { test: /^(?:yi|01-?ai|zeroone)$|yi-|01-?ai|zeroone|零一万物/i, iconKey: 'Yi.Color' },
  { test: /cohere|command-/i, iconKey: 'Cohere.Color' },
  { test: /perplexity|sonar/i, iconKey: 'Perplexity.Color' },
  { test: /nvidia|nemotron/i, iconKey: 'Nvidia.Color' },
  { test: /groq/i, iconKey: 'Groq' },
  { test: /azureai/i, iconKey: 'AzureAI.Color' },
  { test: /azure|microsoft|微软/i, iconKey: 'Azure.Color' },
  { test: /kling|可灵|快手/i, iconKey: 'Kling.Color' },
  { test: /jimeng|即梦/i, iconKey: 'Jimeng.Color' },
  { test: /vidu/i, iconKey: 'Vidu.Color' },
  { test: /flux|bfl/i, iconKey: 'Flux' },
  { test: /midjourney/i, iconKey: 'Midjourney' },
  { test: /suno/i, iconKey: 'Suno' },
  { test: /stability|sdxl/i, iconKey: 'Stability.Color' },
  { test: /cloudflare|@cf\//i, iconKey: 'Cloudflare.Color' },
  { test: /jina/i, iconKey: 'Jina' },
  { test: /ai360|360/i, iconKey: 'Ai360.Color' },
  { test: /baichuan/i, iconKey: 'Baichuan.Color' },
  { test: /internlm/i, iconKey: 'InternLM.Color' },
  { test: /huggingface/i, iconKey: 'HuggingFace.Color' },
  { test: /openrouter/i, iconKey: 'OpenRouter.Color' },
  { test: /siliconflow|siliconcloud/i, iconKey: 'SiliconCloud.Color' },
  { test: /together/i, iconKey: 'Together.Color' },
  { test: /fireworks/i, iconKey: 'Fireworks.Color' },
  { test: /bedrock/i, iconKey: 'Bedrock.Color' },
  { test: /aws/i, iconKey: 'Aws.Color' },
  { test: /cerebras/i, iconKey: 'Cerebras.Color' },
  { test: /sambanova/i, iconKey: 'SambaNova.Color' },
  { test: /deepinfra/i, iconKey: 'DeepInfra.Color' },
  { test: /novita/i, iconKey: 'Novita.Color' },
  { test: /runway/i, iconKey: 'Runway' },
  { test: /luma/i, iconKey: 'Luma.Color' },
  { test: /sub2api/i, iconKey: 'Sub2API' },
]

const PLACEHOLDER_NAMES = new Set([
  '其他',
  'other',
  'others',
  'unknown',
  'default',
  'misc',
])

function isImageUrl(value: string): boolean {
  return /^(?:https?:\/\/|\/|data:image\/)/i.test(value.trim())
}

function resolveFromEntry(raw: string): {
  entry: BrandEntry
  variant: 'Mono' | 'Color' | 'Avatar'
} | null {
  const trimmed = raw.trim()
  if (!trimmed || isImageUrl(trimmed)) return null

  const parts = trimmed.split('.')
  const baseLower = parts[0].trim().toLowerCase()
  const entry = ENTRY_BY_ID.get(baseLower)
  if (entry) {
    const mod = (parts[1] || '').trim().toLowerCase()
    if (mod === 'avatar') return { entry, variant: 'Avatar' }
    if (mod === 'mono') return { entry, variant: 'Mono' }
    if (mod === 'color' || mod === 'brandcolor') {
      return { entry, variant: entry.color ? 'Color' : 'Mono' }
    }
    return { entry, variant: entry.color ? 'Color' : 'Mono' }
  }

  for (const rule of KEYWORD_RULES) {
    if (rule.test.test(trimmed)) {
      const target = rule.iconKey.split('.')
      const matched = ENTRY_BY_ID.get(target[0].toLowerCase())
      if (matched) {
        const wantColor = target[1]?.toLowerCase() === 'color'
        return {
          entry: matched,
          variant: wantColor && matched.color ? 'Color' : 'Mono',
        }
      }
    }
  }

  // Handle org/model or provider:model prefixes.
  const segments = trimmed.split(/[/:]+/).filter(Boolean)
  if (segments.length > 1) {
    for (const seg of segments) {
      const byId = ENTRY_BY_ID.get(seg.toLowerCase())
      if (byId) {
        return { entry: byId, variant: byId.color ? 'Color' : 'Mono' }
      }
      for (const rule of KEYWORD_RULES) {
        if (rule.test.test(seg)) {
          const target = rule.iconKey.split('.')
          const matched = ENTRY_BY_ID.get(target[0].toLowerCase())
          if (matched) {
            const wantColor = target[1]?.toLowerCase() === 'color'
            return {
              entry: matched,
              variant: wantColor && matched.color ? 'Color' : 'Mono',
            }
          }
        }
      }
    }
  }

  return null
}

function BrandImageBadge({
  src,
  size,
  fallbackText,
  containerClassName,
}: {
  src: string
  size: number
  fallbackText: string
  containerClassName?: string
}) {
  const [failed, setFailed] = useState(false)
  return (
    <span
      className={cn(
        'border-border-subtle bg-muted/60 text-muted-foreground relative inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full border text-xs font-bold select-none',
        containerClassName
      )}
      style={{ width: size, height: size }}
      aria-hidden
    >
      <span>{fallbackText}</span>
      {!failed && (
        <img
          src={src}
          alt=''
          loading='lazy'
          decoding='async'
          onError={() => setFailed(true)}
          className='bg-card absolute inset-0 size-full object-cover'
        />
      )}
    </span>
  )
}

/**
 * Resolve the best icon key using explicit icon, vendor icon, vendor name, then model name.
 */
export function resolveBrandIconKey(
  iconName?: string | null,
  vendorIconOrName?: string | null,
  vendorNameOrModelName?: string | null,
  modelName?: string | null
): string {
  const candidates = [iconName, vendorIconOrName, vendorNameOrModelName, modelName]
  for (const candidate of candidates) {
    const trimmed = typeof candidate === 'string' ? candidate.trim() : ''
    if (!trimmed) continue
    if (isImageUrl(trimmed)) return trimmed
    if (resolveFromEntry(trimmed)) return trimmed
  }
  for (const candidate of [modelName, vendorNameOrModelName, vendorIconOrName, iconName]) {
    const trimmed = typeof candidate === 'string' ? candidate.trim() : ''
    if (trimmed && !PLACEHOLDER_NAMES.has(trimmed.toLowerCase())) {
      return trimmed
    }
  }
  return ''
}

export function getLobeIcon(
  iconName: string | undefined | null,
  size: number = 20,
  options?: { containerClassName?: string; bare?: boolean }
): ReactNode {
  const name = typeof iconName === 'string' ? iconName.trim() : ''
  const resolved = name ? resolveFromEntry(name) : null
  const glyphSize = options?.bare ? size : Math.max(14, Math.round(size * 0.62))

  if (resolved) {
    const { entry, variant } = resolved
    const Icon = variant === 'Color' && entry.color ? entry.color : entry.mono

    if (options?.bare) {
      return (
        <span
          className={cn(
            'inline-flex shrink-0 items-center justify-center',
            options.containerClassName
          )}
          style={{ width: size, height: size }}
          aria-hidden
        >
          <Icon size={glyphSize} />
        </span>
      )
    }

    if (variant === 'Avatar') {
      return (
        <span
          className={cn(
            'inline-flex shrink-0 items-center justify-center rounded-full text-white select-none',
            options?.containerClassName
          )}
          style={{
            width: size,
            height: size,
            backgroundColor: entry.avatarBg || '#18181b',
          }}
          aria-hidden
        >
          <entry.mono size={Math.round(size * 0.64)} />
        </span>
      )
    }

    return (
      <span
        className={cn(
          'border-border-subtle bg-muted/60 text-foreground inline-flex shrink-0 items-center justify-center rounded-full border select-none',
          options?.containerClassName
        )}
        style={{ width: size, height: size }}
        aria-hidden
      >
        <Icon size={glyphSize} />
      </span>
    )
  }

  const initial = (name.replace(/^[^a-zA-Z0-9\u4e00-\u9fa5]+/, '').charAt(0) || '?').toUpperCase()

  if (name && isImageUrl(name)) {
    return (
      <BrandImageBadge
        key={name}
        src={name}
        size={size}
        fallbackText={initial}
        containerClassName={options?.containerClassName}
      />
    )
  }

  if (options?.bare) {
    return (
      <span
        className={cn(
          'text-muted-foreground inline-flex shrink-0 items-center justify-center text-[11px] font-semibold',
          options.containerClassName
        )}
        style={{ width: size, height: size }}
        aria-hidden
      >
        {initial}
      </span>
    )
  }

  return (
    <span
      className={cn(
        'border-border-subtle bg-muted/60 text-muted-foreground inline-flex shrink-0 items-center justify-center rounded-full border text-xs font-semibold select-none',
        options?.containerClassName
      )}
      style={{ width: size, height: size }}
      aria-hidden
    >
      {initial}
    </span>
  )
}

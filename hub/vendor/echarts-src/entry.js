/* NJ-QA custom ECharts build: bar, line, scatter; grid, tooltip, legend, markLine, aria (decal); SVG renderer only.
   Rebuild: node build.mjs <path to node_modules holding echarts@6.1.0 + zrender@6.1.0> */
import * as echarts from 'echarts/core';
import { BarChart, LineChart, ScatterChart } from 'echarts/charts';
import { GridComponent, TooltipComponent, LegendComponent, MarkLineComponent, AriaComponent } from 'echarts/components';
import { SVGRenderer } from 'echarts/renderers';
echarts.use([BarChart, LineChart, ScatterChart, GridComponent, TooltipComponent, LegendComponent, MarkLineComponent, AriaComponent, SVGRenderer]);
window.echarts = echarts;

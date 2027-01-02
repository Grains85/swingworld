#pragma once
#include <cmath>
#include <map>
#include <tuple>
#include <vector>

// Partition into small face-connected panels. A window, diagonal contact or
// detached prop must never tow another part of the building through the air.
namespace HqBlastPanels
{
template<class Cells, class Emit>
void Group(const Cells& cubes, int count, double width, Emit emit)
{
    using Key = std::tuple<int,int,int>;
    std::map<Key, std::vector<int>> bins;
    auto bin = [width](double x) { return int(std::floor(x / width)); };
    for (int i = 0; i < count; ++i)
    {
        const auto& c = cubes[i];
        if (c.bKeep || c.bBurst) continue;
        bins[{bin(c.Start.X), bin(c.Start.Y), bin(c.Start.Z)}].push_back(i);
    }
    for (auto& entry : bins)
    {
        auto& pending = entry.second;
        while (!pending.empty())
        {
            std::vector<int> panel{pending.back()};
            pending.pop_back();
            for (size_t j = 0; j < panel.size() && panel.size() < 32; ++j)
            {
                const auto& a = cubes[panel[j]];
                for (size_t k = pending.size(); k > 0 && panel.size() < 32; --k)
                {
                    const auto& b = cubes[pending[k-1]];
                    double x = std::abs(a.Start.X-b.Start.X) - (a.Size.X+b.Size.X)*0.5;
                    double y = std::abs(a.Start.Y-b.Start.Y) - (a.Size.Y+b.Size.Y)*0.5;
                    double z = std::abs(a.Start.Z-b.Start.Z) - (a.Size.Z+b.Size.Z)*0.5;
                    if (x > 0.035 || y > 0.035 || z > 0.035) continue;
                    if ((x >= -0.035) + (y >= -0.035) + (z >= -0.035) != 1) continue;
                    panel.push_back(pending[k-1]);
                    pending[k-1] = pending.back();
                    pending.pop_back();
                }
            }
            if (panel.size() > 1) emit(panel);
        }
    }
}
}

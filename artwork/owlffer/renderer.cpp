// Owl’ffer H7–H11. All artwork uses a 1000-unit square with the origin at top left.
#include <cairo.h>

#include <algorithm>
#include <array>
#include <cmath>
#include <cstdio>
#include <cstdlib>
#include <iostream>
#include <stdexcept>
#include <string>

namespace {
using Color = unsigned;
constexpr Color jam = 0x861f41, dark = 0x7e1a3d, light = 0x902646, cream = 0xfff1ce;
constexpr Color mint = 0xa9d6c5, lavender = 0xb5bae4, peach = 0xffd6be, gold = 0xffd775;
constexpr Color navy = 0x352744, paper = 0xfffaf4;
constexpr double pi = 3.14159265358979323846;
constexpr int frames = 80;
constexpr int preview = 12;
cairo_t* ctx;

double channel(Color c, int shift) { return ((c >> shift) & 255) / 255.; }
void ink(Color c, double opacity = 1) {
    cairo_set_source_rgba(ctx, channel(c, 16), channel(c, 8), channel(c, 0), opacity);
}
void fill(Color c, double opacity = 1) { ink(c, opacity); cairo_fill(ctx); }
void stroke(Color c, double width) {
    ink(c);
    cairo_set_line_width(ctx, width);
    cairo_stroke(ctx);
}
void shaded(double start, double end, Color top, Color middle, Color bottom) {
    auto gradient = cairo_pattern_create_linear(0, start, 0, end);
    double stop = 0;
    for (auto c : {top, middle, bottom}) {
        cairo_pattern_add_color_stop_rgb(gradient, stop, channel(c, 16), channel(c, 8), channel(c, 0));
        stop += .5;
    }
    cairo_set_source(ctx, gradient);
    cairo_fill(ctx);
    cairo_pattern_destroy(gradient);
}

struct Layer {
    Layer(double x, double y, double angle = 0, double scale = 1) {
        cairo_save(ctx);
        cairo_translate(ctx, x, y);
        cairo_rotate(ctx, angle * pi / 180);
        cairo_scale(ctx, scale, scale);
    }
    ~Layer() { cairo_restore(ctx); }
};

void move(double x, double y) { cairo_move_to(ctx, x, y); }
void line(double x, double y) { cairo_line_to(ctx, x, y); }
void curve(double a, double b, double c, double d, double x, double y) {
    cairo_curve_to(ctx, a, b, c, d, x, y);
}
void circle(double x, double y, double r) {
    cairo_new_sub_path(ctx);
    cairo_arc(ctx, x, y, r, 0, 2*pi);
}
void box(double x, double y, double w, double h, double r) {
    cairo_new_sub_path(ctx);
    cairo_arc(ctx, x+w-r, y+r, r, -pi/2, 0);
    cairo_arc(ctx, x+w-r, y+h-r, r, 0, pi/2);
    cairo_arc(ctx, x+r, y+h-r, r, pi/2, pi);
    cairo_arc(ctx, x+r, y+r, r, pi, 3*pi/2);
    cairo_close_path(ctx);
}
double ease(double t, double a, double b) {
    double u = std::clamp((t-a)/(b-a), 0., 1.);
    return u*u*u*(10 + u*(-15 + 6*u));
}
double pulse(double t, double a, double peak, double b) {
    return ease(t,a,peak) - ease(t,peak,b);
}
double blink(double t, double at) {
    return ease(t,at-.035,at) - ease(t,at+.006,at+.055);
}
double breathe(double t) { return 4 * (std::cos(t*2*pi)-1); }

void eye(double x, double y, double closed, double happy = 0, double size = 1) {
    Layer pupil(x, y, 0, size);
    double span = .01 + 49*closed, bend = closed*(4 + 29*happy);
    move(-span, bend*.42);
    curve(-span*.51, -bend*.94, span*.51, -bend*.94, span, bend*.42);
    stroke(jam, 90-58*closed);
}
void owl(double lookX, double lookY, double closed, double happy = 0, double magnify = 0) {
    // Rounded crown, two ear tufts and a continuous lower silhouette.
    move(-202,-349);
    curve(-119,-375,119,-375,202,-349);
    curve(329,-482,430,-381,376,-204);
    curve(440,-121,457,10,446,161);
    curve(435,314,402,421,319,512);
    curve(245,594,-237,599,-319,512);
    curve(-402,421,-435,314,-446,161);
    curve(-457,10,-440,-121,-376,-204);
    curve(-430,-381,-329,-482,-202,-349);
    shaded(-394,513,light,jam,dark);
    move(-345,115);
    curve(-431,353,-462,655,-287,864);
    line(312,860);
    curve(449,675,435,342,338,123);
    shaded(-394,513,light,jam,dark);
    circle(-156,0,234);
    circle(156,0,234);
    fill(cream);
    eye(-157+lookX, 9+lookY, closed, happy);
    eye(157+lookX, 9+lookY, closed, happy, 1 + .42*magnify);
    Layer beak(lookX*.7,48+lookY*.72);
    move(0,-22);
    curve(38,-22,47,-16,32,10);
    curve(18,33,9,42,0,42);
    curve(-10,42,-19,32,-32,10);
    curve(-47,-16,-38,-22,0,-22);
    fill(jam);
}
void wing(double x, double y, double angle, double length, double width) {
    Layer pivot(x,y,angle);
    cairo_scale(ctx,width/110.,length/395.);
    move(-113,20);
    curve(-122,-114,-99,-294,-65,-352);
    curve(-38,-402,21,-411,61,-371);
    curve(116,-315,133,-135,112,-18);
    curve(86,109,78,145,0,150);
    curve(-79,155,-108,100,-113,20);
    shaded(-400,130,0xa42f52,0x912247,jam);
}
void heart(double x, double y, double size, Color color) {
    Layer seal(x,y,0,size/100.);
    move(0,48);
    curve(-12,40,-53,9,-49,-19);
    curve(-46,-45,-16,-51,0,-31);
    curve(16,-51,46,-45,49,-19);
    curve(53,9,12,40,0,48);
    fill(color);
}
void sparkle(double x, double y, double radius, double p) {
    Layer glint(x,y,24*p,radius*(.6+.4*p));
    move(-1,0); line(1,0); move(0,-1); line(0,1);
    stroke(jam,.55);
}

void search(double t) {
    // Start with the lens centered on the pupil for the matching still.
    t = std::fmod(t + .3875, 1.);
    double raise = ease(t,.04,.28) - ease(t,.77,.97);
    double left = pulse(t,.28,.46,.65), right = pulse(t,.51,.70,.87);
    double dx = 50*(1-raise) - 40*left + 32*right;
    double dy = 43*(1-raise) - 26*left + 16*right;
    {
        Layer head(425-12*left,512+breathe(t),-5-3*left+4*right,.88);
        owl(16-35*left+12*right,15-20*left,blink(t,.16)+blink(t,.85),0,raise);
    }
    Layer lens(564+dx,507+dy,4*left-2*right);
    move(105,105); line(310,310); stroke(navy,66);
    circle(0,0,148); fill(0x86d6f3,.23);
    circle(0,0,148); stroke(navy,30);
    cairo_arc(ctx,0,0,106,pi*1.14,pi*1.42); stroke(0xffffff,18);
    circle(-104,0,9); fill(0xffffff);
    wing(100-dx*.55,329-dy*.7,36+dx*.24,193-dy*.32,78);
}

void waitForDate(double t) {
    double gaze = ease(t,.10,.27)-ease(t,.72,.91);
    double flip = ease(t,.63,.83);
    {
        Layer head(422,472+breathe(t)+9*flip*(1-flip),5+5*gaze,.83);
        owl(27+18*gaze,32+24*gaze,blink(t,.09)+blink(t,.67));
    }
    Layer glass(742,741,180*flip);
    // The mound and the reservoir exchange positions at the turn of the glass.
    double sand = ease(t,0,.60);
    move(-102,-128); line(102,-128);
    curve(102,-53,66,-29,18,0);
    curve(66,29,102,53,102,128);
    line(-102,128);
    curve(-102,53,-66,29,-18,0);
    curve(-66,-29,-102,-53,-102,-128);
    cairo_close_path(ctx);
    ink(cream);
    cairo_fill_preserve(ctx);
    stroke(navy,18);
    auto mound = [](double amount) {
        if (amount < .001) return;
        Layer heap(0,118);
        cairo_scale(ctx,1,amount);
        move(-88,0);
        curve(-77,-28,-28,-52,0,-62);
        curve(28,-52,77,-28,88,0);
        fill(gold);
    };
    mound(sand);
    {
        Layer upper(0,0,180);
        mound(1-sand);
    }
    if (sand > 0 && sand < 1) {
        move(0,-70*(1-ease(t,.42,.59))); line(0,119-62*sand);
        stroke(gold,9);
    }
    box(-125,-150,250,39,17);
    box(-125,111,250,39,17);
    fill(navy);
}

void mail(double t) {
    double out = ease(t,.18,.55)-ease(t,.67,.95);
    double fly = ease(t,.21,.40)-ease(t,.73,.94);
    double rise = ease(t,.34,.58)-ease(t,.58,.78);
    double lift = pulse(t,.08,.22,.47);
    {
        Layer head(500,441+breathe(t)+18*lift,-6*out,.81);
        owl(36*out,-41*rise,blink(t,.17)+blink(t,.86));
    }
    wing(236,750,-22+47*fly,170+48*fly,74);
    wing(764,750,22+29*fly,170+48*fly,74);
    Layer letter(500+217*fly+68*rise,747-150*fly-310*rise+14*lift,-19*rise+7*lift,1-.25*fly-.21*rise);
    box(-216,-132,432,264,24);
    ink(cream);
    cairo_fill_preserve(ctx);
    stroke(navy,20);
    move(-201,-111); line(0,23); line(201,-111); stroke(navy,16);
    heart(0,17,107,jam);
}

void encourage(double t) {
    double nod = pulse(t,.03,.18,.37)+.54*pulse(t,.38,.5,.66);
    double lift = pulse(t,.15,.43,.71);
    double beat = pulse(t,.23,.39,.49)+.7*pulse(t,.48,.61,.73);
    Layer scene(0,breathe(t));
    {
        Layer head(409,539+43*nod,-5+4*nod,.855);
        owl(0,12*nod,1,1);
    }
    wing(141,790,-148,218,82);
    wing(669,775,34+7*nod-11*lift,308+46*lift,86);
    heart(815,257-21*beat,146+32*beat,cream);
}

void accepted(double t) {
    double toss = pulse(t,.11,.35,.59);
    double settle = pulse(t,.59,.66,.80);
    double bend = pulse(t,.02,.11,.22)+.43*settle;
    double y = 627+breathe(t)+31*bend-19*toss;
    Layer scene(0,0);
    {
        Layer head(490,y,-4+4*toss,.71);
        owl(0,-13*toss,1,1);
    }
    for (int side : {-1,1}) {
        wing(490+side*224,y+190,side*(39-12*toss),321+34*toss,75);
    }
    sparkle(131,410,28,toss);
    sparkle(871,355,30,pulse(t,.28,.45,.62));
    Layer cap(470+28*toss,296-143*toss+31*bend-14*settle,-4+12*toss);
    box(-157,-20,314,109,24); fill(navy);
    move(-271,-22); line(0,-103); line(271,-22); line(0,62);
    cairo_close_path(ctx);
    stroke(navy,14);
    move(-271,-22); line(0,-103); line(271,-22); line(0,62);
    fill(0x49395b);
    move(0,-22); line(204,4); stroke(gold,14);
    circle(0,-22,14); fill(gold);
    Layer tassel(204,4,10-22*toss+10*settle);
    move(0,0); line(0,100); stroke(navy,23);
    move(0,0); line(0,100); stroke(gold,13);
    box(-21,77,42,68,18); fill(navy);
    box(-15,82,30,58,14); fill(gold);
}

struct Pose {
    const char* title;
    Color background;
    void (*draw)(double);
};
constexpr std::array<Pose,5> poses{{
    {"H7   Searching", mint, search},
    {"H8   Waiting", lavender, waitForDate},
    {"H9   Mail", mint, mail},
    {"H10   Encouragement", peach, encourage},
    {"H11   Accepted", gold, accepted},
}};

void label(const char* text, int size, int y, Color color) {
    ink(color);
    cairo_select_font_face(ctx,"sans-serif",CAIRO_FONT_SLANT_NORMAL,CAIRO_FONT_WEIGHT_BOLD);
    cairo_set_font_size(ctx,size);
    cairo_text_extents_t ext;
    cairo_text_extents(ctx,text,&ext);
    move(128-ext.width/2-ext.x_bearing,y);
    cairo_show_text(ctx,text);
}
void tile(const Pose& pose, double t) {
    ink(pose.background);
    cairo_paint(ctx);
    pose.draw(t);
}
void sheet(double t) {
    ink(paper);
    cairo_paint(ctx);
    label("Owl’ffer",37,126,jam);
    label("OFFERPLUS    /    VOL. 2",13,155,navy);
    for (size_t i=0; i<poses.size(); ++i) {
        Layer cell((i+1)%3*256,(i+1)/3*256);
        label(poses[i].title,15,243,navy);
        box(20,8,216,216,38);
        cairo_clip(ctx);
        Layer frame(20,8,0,.216);
        tile(poses[i],t);
    }
}

// The Python encoder consumes one native-endian Cairo RGB24 canvas per frame.
//= openspec/changes/add-owlffer-artwork/specs/mascot-exports/spec.md#requirement-motion-pack
//# The exporter SHALL generate five 3.2 second animations at 128 and 512 pixels, representative stills and a combined preview.
void movie(int id) {
    constexpr int height = 512;
    int width = id == preview ? 768 : 512;
    auto canvas = cairo_image_surface_create(CAIRO_FORMAT_RGB24,width,height);
    ctx = cairo_create(canvas);
    cairo_set_line_cap(ctx,CAIRO_LINE_CAP_ROUND);
    cairo_set_line_join(ctx,CAIRO_LINE_JOIN_ROUND);
    for (int frame=0; frame<frames; ++frame) {
        Layer reset(0,0);
        double t = static_cast<double>(frame)/frames;
        if (id == preview) {
            sheet(t);
        } else {
            Layer scale(0,0,0,width/1000.);
            tile(poses.at(id-7),t);
        }
        cairo_surface_flush(canvas);
        if (cairo_status(ctx) != CAIRO_STATUS_SUCCESS)
            throw std::runtime_error(cairo_status_to_string(cairo_status(ctx)));
        auto pixels = cairo_image_surface_get_data(canvas);
        auto row = cairo_image_surface_get_stride(canvas);
        if (std::fwrite(pixels,row,height,stdout) != height)
            throw std::runtime_error("Failed to write animation frame");
    }
    cairo_destroy(ctx);
    cairo_surface_destroy(canvas);
}
}

int main(int argc, char** argv) {
    try {
        int id = argc == 2 ? std::stoi(argv[1]) : 0;
        if (id < 7 || id > preview) throw std::invalid_argument("Expected H7–H11 or preview ID 12");
        movie(id);
    } catch (const std::exception& error) {
        std::cerr << error.what() << '\n';
        return EXIT_FAILURE;
    }
}

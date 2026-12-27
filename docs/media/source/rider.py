import bpy, math, sys
from mathutils import Vector
out, frames, size, samples = sys.argv[sys.argv.index("--")+1:][0], int(sys.argv[-3]), int(sys.argv[-2]), int(sys.argv[-1])
bpy.ops.wm.read_factory_settings(use_empty=True)
sc=bpy.context.scene
root=bpy.data.objects.new("root",None); sc.collection.objects.link(root)
def hexc(h):
    c=[int(h[i:i+2],16)/255 for i in (0,2,4)]
    return tuple(((x/12.92) if x<=.04045 else ((x+.055)/1.055)**2.4) for x in c)+(1,)
def mat(name,h,rough=.45,coat=.0,emit=0):
    m=bpy.data.materials.new(name); m.use_nodes=True
    b=next(n for n in m.node_tree.nodes if n.type=="BSDF_PRINCIPLED")
    b.inputs["Base Color"].default_value=hexc(h); b.inputs["Roughness"].default_value=rough
    if "Coat Weight" in b.inputs: b.inputs["Coat Weight"].default_value=coat
    if emit: b.inputs["Emission Color"].default_value=hexc(h); b.inputs["Emission Strength"].default_value=emit
    return m
ORANGE=mat("o","F2813A",.3,.6); TEAL=mat("t","0F6C75",.4,.3); DEEP=mat("d","0B4A52",.5); CREAM=mat("c","FBEBD6",.7); DARK=mat("k","1E2629",.6); SEAT=mat("s","4A2E22",.6); STEEL=mat("m","C9D2D3",.25); VISOR=mat("v","0A1214",.08,1); SKIN=mat("sk","A86B45",.6); LAMP=mat("l","FFE2A8",.3,0,6); RED=mat("r","E23B2E",.4,0,2.5); LEAF=mat("lf","FFB876",.5)
def fin(o,m,smooth=True):
    o.data.materials.append(m); o.parent=root
    if smooth:
        for p in o.data.polygons: p.use_smooth=True
    return o
def box(loc,dim,m,bev=.05,rot=(0,0,0)):
    bpy.ops.mesh.primitive_cube_add(size=1,location=loc,rotation=rot); o=bpy.context.object; o.scale=dim
    bpy.ops.object.transform_apply(location=False,rotation=False,scale=True)
    b=o.modifiers.new("b","BEVEL"); b.width=min(bev,min(dim)*.49); b.segments=6
    return fin(o,m)
def ball(loc,dim,m,rot=(0,0,0)):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=40,ring_count=24,radius=1,location=loc,rotation=rot); o=bpy.context.object; o.scale=dim; return fin(o,m)
def cap(a,b,r,m,r2=None):
    a,b=Vector(a),Vector(b); d=b-a; r2=r2 or r
    bpy.ops.mesh.primitive_cone_add(vertices=32,radius1=r,radius2=r2,depth=d.length,location=(a+b)/2,rotation=d.to_track_quat('Z','Y').to_euler()); fin(bpy.context.object,m)
    ball(a,(r,)*3,m); ball(b,(r2,)*3,m)
def wheel(y):
    bpy.ops.mesh.primitive_torus_add(major_radius=.2,minor_radius=.085,major_segments=48,minor_segments=20,location=(0,y,.285),rotation=(0,math.pi/2,0)); fin(bpy.context.object,DARK)
    bpy.ops.mesh.primitive_cylinder_add(vertices=40,radius=.15,depth=.1,location=(0,y,.285),rotation=(0,math.pi/2,0)); fin(bpy.context.object,STEEL)
wheel(.78); wheel(-.62)
# scooter
ball((0,.78,.45),(.13,.34,.16),ORANGE)                     # front mudguard
cap((0,.76,.42),(0,.58,1.08),.06,STEEL)                    # fork
box((0,.56,.78),(.5,.12,.72),ORANGE,.06,(math.radians(14),0,0)) # leg shield
box((0,.16,.4),(.36,.8,.1),ORANGE,.05)                     # floor
box((0,.16,.455),(.28,.6,.03),DARK,.012)
ball((0,-.52,.62),(.27,.52,.29),ORANGE)                    # rear body
box((0,-.2,.62),(.36,.26,.46),ORANGE,.1)
ball((0,-.62,.47),(.13,.36,.17),DARK)
box((0,-.26,.92),(.36,.72,.13),SEAT,.06)                   # seat
box((0,.56,1.14),(.3,.2,.16),ORANGE,.07)                   # head
ball((0,.665,1.14),(.085,.04,.075),LAMP)
cap((-.36,.5,1.2),(.36,.5,1.2),.026,DARK); cap((-.4,.49,1.2),(-.27,.49,1.2),.04,DARK); cap((.27,.49,1.2),(.4,.49,1.2),.04,DARK)
for s in(-1,1): cap((s*.3,.52,1.2),(s*.36,.56,1.42),.013,STEEL); ball((s*.37,.56,1.45),(.07,.02,.05),DARK)
ball((0,-1.0,.74),(.1,.04,.05),RED)
cap((.17,-.4,.32),(.2,-.95,.38),.05,STEEL)                 # exhaust
# box with the twig on it
box((0,-.78,.99),(.46,.5,.05),DARK,.02)
box((0,-.8,1.32),(.66,.6,.62),TEAL,.07); box((0,-.8,1.6),(.69,.63,.1),DEEP,.045)
def twig(pt,n):  # a stem and two leaves on a face; n is the way it faces
    x,y,z=pt; up=Vector((0,0,1)); n=Vector(n); side=up.cross(n)
    P=lambda a,b: Vector(pt)+side*a+up*b
    cap(P(-.03,-.17),P(.0,.12),.016,CREAM)
    for a,b,r in((.085,.05,-.8),(-.08,-.02,.8),(.05,.16,-.35)):
        c=P(a,b); bpy.ops.mesh.primitive_uv_sphere_add(segments=24,ring_count=12,location=c); o=bpy.context.object
        o.rotation_euler=(n.to_track_quat('Y','Z').to_matrix().to_4x4() @ __import__("mathutils").Matrix.Rotation(-r,4,'Y')).to_euler(); o.scale=(.045,.012,.095); fin(o,LEAF)
twig((0,-1.105,1.3),(0,-1,0)); twig((.335,-.8,1.3),(1,0,0)); twig((-.335,-.8,1.3),(-1,0,0))
# rider
hip=(0,-.2,1.04)
for s in(-1,1):
    cap((s*.12,-.2,1.06),(s*.19,.24,1.03),.1,DARK,.085); cap((s*.19,.24,1.03),(s*.15,.2,.58),.08,DARK,.062)
    box((s*.15,.27,.5),(.13,.3,.11),CREAM,.05)
    cap((s*.23,-.14,1.5),(s*.35,.13,1.3),.085,CREAM,.07); cap((s*.35,.13,1.3),(s*.33,.44,1.24),.068,CREAM,.055); ball((s*.33,.47,1.23),(.06,.07,.055),DARK)
cap((0,-.24,1.12),(0,-.14,1.46),.205,CREAM,.215)
box((0,-.18,1.3),(.45,.42,.07),TEAL,.03)                   # stripe
cap((0,-.12,1.6),(0,-.08,1.75),.07,SKIN)
ball((0,-.04,1.86),(.17,.185,.18),SKIN); ball((0,-.065,1.9),(.215,.24,.215),TEAL)
ball((0,.045,1.87),(.185,.165,.105),VISOR); box((0,-.07,2.105),(.07,.32,.03),LEAF,.014)
# light and camera
sc.world=bpy.data.worlds.new("w"); sc.world.use_nodes=True
bg=next(n for n in sc.world.node_tree.nodes if n.type=="BACKGROUND"); bg.inputs[0].default_value=(.82,.9,1,1); bg.inputs[1].default_value=.55
def area(loc,e,sz,c):
    l=bpy.data.lights.new("a","AREA"); l.energy=e; l.size=sz; l.color=c; o=bpy.data.objects.new("a",l); o.location=loc; o.rotation_euler=(Vector((0,0,1))-Vector(loc)).to_track_quat('-Z','Y').to_euler(); sc.collection.objects.link(o)
area((-3,-3.2,5),420,2.5,(1,.93,.82)); area((4,1,2.5),130,3,(.75,.88,1)); area((0,4,3),160,2,(1,.8,.6))
cam=bpy.data.cameras.new("c"); cam.type="ORTHO"; cam.ortho_scale=2.75; co=bpy.data.objects.new("c",cam); sc.collection.objects.link(co)
el=math.radians(36); target=Vector((0,0,1.0)); co.location=target+Vector((0,-math.cos(el),math.sin(el)))*8; co.rotation_euler=(target-co.location).to_track_quat('-Z','Y').to_euler(); sc.camera=co
sc.render.engine="CYCLES"; sc.cycles.samples=samples; sc.cycles.use_denoising=True
try:
    p=bpy.context.preferences.addons["cycles"].preferences; p.compute_device_type="METAL"; p.get_devices(); [setattr(d,"use",True) for d in p.devices]; sc.cycles.device="GPU"
except Exception as e: print("cpu",e)
sc.render.resolution_x=sc.render.resolution_y=size; sc.render.film_transparent=True; sc.view_settings.view_transform="Standard"; sc.render.image_settings.file_format="PNG"; sc.render.image_settings.color_mode="RGBA"
for i in [int(__import__("os").environ["ONE"])] if "ONE" in __import__("os").environ else range(frames):
    root.rotation_euler=(0,0,-2*math.pi*i/frames); sc.render.filepath=f"{out}/{i:02d}.png"; bpy.ops.render.render(write_still=True)

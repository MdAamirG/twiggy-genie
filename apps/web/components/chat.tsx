"use client";

import { Conversation } from "@/components/conversation";
import { Member } from "@/components/session";

export const Chat = () => <Member>{(profile) => <Conversation profile={profile} />}</Member>;
